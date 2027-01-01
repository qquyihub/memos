import { Hono } from "hono";
import type { Env, UserPayload } from "../types";
import { authRequired } from "../middleware/auth";
import * as memoDB from "../db/memo";

type SpaceRssApiApp = { Bindings: Env; Variables: { user: UserPayload } };

export const spaceRssApiRoutes = new Hono<SpaceRssApiApp>();
export const spaceRssFeedRoutes = new Hono<{ Bindings: Env }>();

const MAX_TOKENS_PER_MEMBER = 10;
const FEED_PAGE_SIZE = 50;

interface SpaceRow {
  id: number;
  uid: string;
  title?: string;
  description?: string;
}

async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function generateToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const secret = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `srss_${secret}`;
}

function getMemoTitle(content: string): string {
  return content.split("\n")[0]?.replace(/^#+\s*/, "").slice(0, 100) || "Untitled";
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

async function findActiveMembership(db: D1Database, spaceUid: string, userId: number): Promise<SpaceRow | null> {
  return db.prepare(
    `SELECT s.id, s.uid, s.title, s.description
     FROM space s
     JOIN space_member sm ON sm.space_id = s.id
     JOIN user u ON u.id = sm.user_id AND u.row_status = 'NORMAL'
     WHERE s.uid = ? AND sm.user_id = ? AND sm.status = 'ACTIVE'
       AND sm.role IN ('ADMIN', 'USER')`
  ).bind(spaceUid, userId).first<SpaceRow>();
}

function buildFeedXml(
  baseUrl: string,
  feedUrl: string,
  title: string,
  description: string,
  memos: memoDB.MemoRow[],
): string {
  const now = new Date().toUTCString();
  const items = memos.map((memo) => {
    const itemTitle = getMemoTitle(memo.content);
    const pubDate = new Date(memo.created_ts * 1000).toUTCString();
    const link = `${baseUrl}/memos/${memo.uid}`;
    return `    <item>
      <title>${escapeXml(itemTitle)}</title>
      <link>${escapeXml(link)}</link>
      <guid isPermaLink="true">${escapeXml(link)}</guid>
      <pubDate>${pubDate}</pubDate>
      <description>${escapeXml(memo.content)}</description>
    </item>`;
  });

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(title)}</title>
    <link>${escapeXml(baseUrl)}</link>
    <description>${escapeXml(description)}</description>
    <language>zh-CN</language>
    <lastBuildDate>${now}</lastBuildDate>
    <atom:link href="${escapeXml(feedUrl)}" rel="self" type="application/rss+xml"/>
${items.join("\n")}
  </channel>
</rss>`;
}

// A member can create up to ten independent feed links for different readers.
spaceRssApiRoutes.get("/:spaceUid/rss-tokens", authRequired, async (c) => {
  const user = c.get("user");
  const spaceUid = c.req.param("spaceUid");
  const space = await findActiveMembership(c.env.DB, spaceUid, user.id);
  if (!space) {
    return c.json({ code: 5, message: "space not found", details: [] }, 404);
  }

  const { results } = await c.env.DB.prepare(
    `SELECT uid, created_ts FROM space_rss_token
     WHERE space_id = ? AND user_id = ?
     ORDER BY created_ts DESC, id DESC`
  ).bind(space.id, user.id).all<{ uid: string; created_ts: number }>();

  return c.json({
    tokens: results.map((row) => ({
      uid: row.uid,
      name: `spaces/${space.uid}/rssTokens/${row.uid}`,
      createdTs: row.created_ts,
    })),
  }, 200, {
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
  });
});

spaceRssApiRoutes.post("/:spaceUid/rss-tokens", authRequired, async (c) => {
  const user = c.get("user");
  const spaceUid = c.req.param("spaceUid");
  const space = await findActiveMembership(c.env.DB, spaceUid, user.id);
  if (!space) {
    return c.json({ code: 5, message: "space not found", details: [] }, 404);
  }

  const token = generateToken();
  const uid = crypto.randomUUID();
  const tokenHash = await hashToken(token);
  // Keep the per-member limit inside the INSERT statement so concurrent
  // requests cannot race past the configured cap.
  const row = await c.env.DB.prepare(
    `INSERT INTO space_rss_token (uid, space_id, user_id, token_hash)
     SELECT ?, ?, ?, ?
     WHERE (SELECT COUNT(*) FROM space_rss_token WHERE space_id = ? AND user_id = ?) < ?
     RETURNING uid, created_ts`
  ).bind(
    uid,
    space.id,
    user.id,
    tokenHash,
    space.id,
    user.id,
    MAX_TOKENS_PER_MEMBER,
  ).first<{ uid: string; created_ts: number }>();

  if (!row) {
    const count = await c.env.DB.prepare(
      "SELECT COUNT(*) AS count FROM space_rss_token WHERE space_id = ? AND user_id = ?"
    ).bind(space.id, user.id).first<{ count: number }>();
    if ((count?.count ?? 0) >= MAX_TOKENS_PER_MEMBER) {
      return c.json({ code: 8, message: `at most ${MAX_TOKENS_PER_MEMBER} RSS tokens are allowed per Space member`, details: [] }, 429);
    }
    return c.json({ code: 13, message: "failed to create RSS token", details: [] }, 500);
  }

  const feedUrl = new URL(`/spaces/${encodeURIComponent(space.uid)}/rss.xml`, new URL(c.req.url).origin);
  feedUrl.searchParams.set("token", token);

  // The raw bearer token is returned only at creation time; it is never stored.
  return c.json({
    token: row.uid,
    secret: token,
    createdTs: row.created_ts,
    feedUrl: feedUrl.toString(),
  }, 201, {
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
  });
});

spaceRssApiRoutes.delete("/:spaceUid/rss-tokens/:tokenUid", authRequired, async (c) => {
  const user = c.get("user");
  const spaceUid = c.req.param("spaceUid");
  const tokenUid = c.req.param("tokenUid");
  const space = await findActiveMembership(c.env.DB, spaceUid, user.id);
  if (!space) {
    return c.json({ code: 5, message: "space not found", details: [] }, 404);
  }

  const deleted = await c.env.DB.prepare(
    "DELETE FROM space_rss_token WHERE uid = ? AND space_id = ? AND user_id = ? RETURNING uid"
  ).bind(tokenUid, space.id, user.id).first<{ uid: string }>();
  if (!deleted) {
    return c.json({ code: 5, message: "RSS token not found", details: [] }, 404);
  }
  return c.json({});
});

// With no token this endpoint is a public-only feed. With a token it becomes
// the subscribing member's personal view of the Space and is never shared-cacheable.
spaceRssFeedRoutes.get("/:spaceUid/rss.xml", async (c) => {
  const spaceUid = c.req.param("spaceUid");
  const token = c.req.query("token");
  let space: SpaceRow | null;
  let memberUserId: number | undefined;

  if (token !== undefined) {
    if (!/^srss_[a-f0-9]{64}$/.test(token)) {
      return c.text("RSS feed not found", 404);
    }
    const tokenHash = await hashToken(token);
    const tokenOwner = await c.env.DB.prepare(
      `SELECT s.id, s.uid, s.title, s.description, t.user_id
       FROM space_rss_token t
       JOIN space s ON s.id = t.space_id
       JOIN space_member sm ON sm.space_id = s.id AND sm.user_id = t.user_id
         AND sm.status = 'ACTIVE' AND sm.role IN ('ADMIN', 'USER')
       JOIN user u ON u.id = t.user_id AND u.row_status = 'NORMAL'
       WHERE s.uid = ? AND t.token_hash = ?`
    ).bind(spaceUid, tokenHash).first<SpaceRow & { user_id: number }>();

    if (!tokenOwner) {
      return c.text("RSS feed not found", 404);
    }
    space = tokenOwner;
    memberUserId = tokenOwner.user_id;
  } else {
    // Do not return private Space metadata in the anonymous/public feed.
    space = await c.env.DB.prepare("SELECT id, uid FROM space WHERE uid = ?")
      .bind(spaceUid)
      .first<SpaceRow>();
    if (!space) {
      return c.text("RSS feed not found", 404);
    }
  }

  const commonOptions = {
    rowStatus: "NORMAL",
    excludeComments: true,
    pageSize: FEED_PAGE_SIZE,
    offset: 0,
    orderBy: "created_ts desc",
    filterWhere: "memo.space_id = ?",
    filterParams: [space.id],
  };

  const { memos } = memberUserId === undefined
    ? await memoDB.listMemos(c.env.DB, {
        ...commonOptions,
        visibility: "PUBLIC",
      })
    : await memoDB.listMemos(c.env.DB, {
        ...commonOptions,
        filterWhere: "memo.space_id = ? AND (memo.visibility IN ('PUBLIC', 'PROTECTED', 'SPACE') OR (memo.visibility = 'PRIVATE' AND memo.creator_id = ?))",
        filterParams: [space.id, memberUserId],
      });

  const baseUrl = new URL(c.req.url).origin;
  const feedUrl = new URL(`/spaces/${encodeURIComponent(space.uid)}/rss.xml`, baseUrl);
  if (token !== undefined) feedUrl.searchParams.set("token", token);

  const isMemberFeed = memberUserId !== undefined;
  const xml = buildFeedXml(
    baseUrl,
    feedUrl.toString(),
    isMemberFeed ? `${space.title || "Space"} - Member RSS` : "Memos - Public Space RSS",
    isMemberFeed
      ? "Memos readable by this active Space member."
      : "Public memos from this Space.",
    memos,
  );

  return c.body(xml, 200, {
    "Content-Type": "application/xml; charset=utf-8",
    "Cache-Control": isMemberFeed ? "private, no-store, max-age=0" : "public, max-age=600",
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex, nofollow",
  });
});
