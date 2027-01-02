import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, test } from "node:test";
import app from "../src/index.ts";
import { createAccessToken, createRefreshToken } from "../src/auth/jwt.ts";

const secret = "local-security-regression-test-secret";
let sqlite;
let env;
let tokens;
let objects;

// Exercise production routes and SQL against the real schema without using
// Cloudflare credentials, a remote database, or an R2 bucket.
beforeEach(async () => {
  sqlite = new DatabaseSync(":memory:");
  for (const name of ["0001_initial.sql", "0002_webhooks.sql", "0003_performance_indexes.sql", "0004_spaces.sql", "0005_space_rss_tokens.sql", "0006_ai_suggest_tag_rate_limits.sql"]) {
    sqlite.exec(readFileSync(new URL(`../../migrations/${name}`, import.meta.url), "utf8"));
  }

  const DB = {
    prepare(sql) {
      const prepare = (parameters = []) => ({
        bind: (...values) => prepare(values),
        first: async () => sqlite.prepare(sql).get(...parameters) ?? null,
        all: async () => ({ results: sqlite.prepare(sql).all(...parameters) }),
        run: async () => sqlite.prepare(sql).run(...parameters),
      });
      return prepare();
    },
  };
  objects = new Map();
  const BUCKET = {
    async put(key, body) {
      objects.set(key, new Uint8Array(body));
    },
    async get(key, options) {
      const object = objects.get(key);
      if (!object) return null;
      const body = options?.range ? object.slice(options.range.offset, options.range.offset + options.range.length) : object;
      return { body, size: object.length };
    },
    async delete(key) {
      objects.delete(key);
    },
  };
  env = { DB, BUCKET, JWT_SECRET: secret, INSTANCE_NAME: "security-test" };
  sqlite.exec(`
    INSERT INTO user (id, username, password_hash, role) VALUES
      (1, 'admin', 'unused', 'ADMIN'), (2, 'alice', 'unused', 'USER'), (3, 'bob', 'unused', 'USER');
    INSERT INTO memo (id, uid, creator_id, content, visibility) VALUES
      (1, 'publicmemo', 2, 'public fixture', 'PUBLIC'),
      (2, 'protectedmemo', 2, 'protected fixture', 'PROTECTED'),
      (3, 'privatememo', 2, 'private fixture', 'PRIVATE');
  `);
  tokens = {};
  for (const [id, username, role] of [
    [1, "admin", "ADMIN"],
    [2, "alice", "USER"],
    [3, "bob", "USER"],
  ]) {
    const user = { id, username, role, status: "NORMAL" };
    const access = await createAccessToken(user, secret);
    const refresh = await createRefreshToken(user, `session-${id}`, secret);
    tokens[username] = { access: access.token, refresh: refresh.token };
  }
});

afterEach(() => sqlite.close());

function request(path, options = {}) {
  // Hono's Cloudflare runtime normally provides this automatically. Supply a
  // small compatible context in route tests so webhook waitUntil calls work.
  const executionCtx = {
    waitUntil(promise) {
      void Promise.resolve(promise).catch(() => {});
    },
    passThroughOnException() {},
  };
  return app.request(`https://memos.test${path}`, options, env, executionCtx);
}

function asUser(username, body) {
  return {
    headers: { Authorization: `Bearer ${tokens[username].access}`, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  };
}

function asCookie(username) {
  return { headers: { Cookie: `memos_refresh=${tokens[username].refresh}` } };
}

function addOAuthProvider(uid = "test-idp") {
  sqlite.prepare(
    "INSERT INTO idp (uid, name, type, identifier_filter, config) VALUES (?, ?, ?, ?, ?)",
  ).run(
    uid,
    "Test OAuth",
    "oauth2",
    "",
    JSON.stringify({
      clientId: "test-client",
      clientSecret: "test-secret",
      tokenUrl: "https://idp.test/oauth/token",
      userInfoUrl: "https://idp.test/oauth/userinfo",
      fieldMapping: {
        identifier: "sub",
        displayName: "name",
        email: "email",
        avatarUrl: "avatar_url",
      },
    }),
  );
}

function mockOAuthProvider(subject) {
  const originalFetch = globalThis.fetch;
  let tokenExchanges = 0;
  globalThis.fetch = async (input) => {
    const url = new URL(input);
    if (url.href === "https://idp.test/oauth/token") {
      tokenExchanges += 1;
      return new Response(JSON.stringify({ access_token: "test-access-token" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.href === "https://idp.test/oauth/userinfo") {
      return new Response(JSON.stringify({
        sub: subject,
        name: "External User",
        email: "external@example.test",
        avatar_url: "https://idp.test/avatar.png",
      }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    throw new Error("Unexpected OAuth test request");
  };
  return {
    get tokenExchanges() {
      return tokenExchanges;
    },
    restore() {
      globalThis.fetch = originalFetch;
    },
  };
}

function addAttachment({ uid = "file", mime = "text/plain", memoId = 2, filename = "fixture.txt", creatorId = 2 } = {}) {
  const bytes = new TextEncoder().encode("harmless attachment fixture");
  objects.set(uid, bytes);
  sqlite
    .prepare("INSERT INTO attachment (uid, creator_id, filename, type, size, memo_id, reference) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(uid, creatorId, filename, mime, bytes.length, memoId, uid);
  return `/file/attachments/${uid}/fixture.txt`;
}

test("AI provider API keys are write-only and AI settings are admin-only", async () => {
  const setting = {
    providers: [{
      id: "provider-1",
      title: "Private provider",
      type: 1,
      endpoint: "https://api.example.com/v1",
      apiKey: "sk-secret-provider-key",
      apiKeySet: false,
      apiKeyHint: "sk-secret-provider-key",
    }],
    transcription: {
      providerId: "provider-1",
      model: "whisper-test",
      language: "",
      prompt: "",
    },
  };
  sqlite.prepare("INSERT INTO system_setting (name, value) VALUES (?, ?)").run(
    "instance/settings/AI",
    JSON.stringify(setting),
  );

  const direct = await request("/api/v1/instance/settings/AI", asUser("admin"));
  assert.equal(direct.status, 200);
  const directBody = await direct.json();
  const directProvider = directBody.aiSetting.providers[0];
  assert.equal(directProvider.apiKey, "");
  assert.equal(directProvider.apiKeySet, true);
  assert.equal(directProvider.apiKeyHint, "sk-s…-key");
  assert.equal(JSON.stringify(directBody).includes("sk-secret-provider-key"), false);

  const ordinary = await request("/api/v1/instance/settings/AI", asUser("alice"));
  assert.equal(ordinary.status, 403);

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ data: [{ id: "model-a" }] }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
  try {
    const updated = await request("/api/v1/instance/settings/AI", {
      method: "PATCH",
      ...asUser("admin", {
        setting: {
          name: "instance/settings/AI",
          aiSetting: {
            providers: [{
              id: "provider-2",
              title: "Updated provider",
              type: 1,
              endpoint: "https://api.example.com/v1",
              apiKey: "sk-updated-secret",
            }],
          },
        },
      }),
    });
    assert.equal(updated.status, 200);
    const updatedBody = await updated.json();
    assert.equal(updatedBody.aiSetting.providers[0].apiKey, "");
    assert.equal(updatedBody.aiSetting.providers[0].apiKeySet, true);
    assert.equal(JSON.stringify(updatedBody).includes("sk-updated-secret"), false);
    assert.equal(
      sqlite.prepare("SELECT value FROM system_setting WHERE name = 'instance/settings/AI'").get().value.includes("sk-updated-secret"),
      true,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("legacy Cloudflare Workers AI transcription remains usable without a BYOK API key", async () => {
  sqlite.prepare("INSERT INTO system_setting (name, value) VALUES (?, ?)").run(
    "instance/settings/AI",
    JSON.stringify({
      providers: [{
        id: "cloudflare-ai",
        title: "Cloudflare Workers AI",
        type: 1,
        endpoint: "",
        apiKey: "",
      }],
      transcription: {
        providerId: "cloudflare-ai",
        model: "@cf/openai/whisper",
        language: "",
        prompt: "",
      },
    }),
  );

  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response(JSON.stringify({ data: [] }), { status: 200 });
  };
  try {
    const response = await request("/api/v1/instance/settings/AI", {
      method: "PATCH",
      ...asUser("admin", {
        setting: {
          name: "instance/settings/AI",
          aiSetting: {
            providers: [{
              id: "cloudflare-ai",
              title: "Cloudflare Workers AI",
              type: 1,
              endpoint: "",
              apiKey: "",
            }],
            transcription: {
              providerId: "cloudflare-ai",
              model: "@cf/openai/whisper",
              language: "",
              prompt: "",
            },
          },
        },
      }),
    });
    assert.equal(response.status, 200);
    assert.equal(calls, 0);
    const saved = JSON.parse(sqlite.prepare("SELECT value FROM system_setting WHERE name = 'instance/settings/AI'").get().value);
    assert.equal(saved.transcription.providerId, "cloudflare-ai");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("AI provider updates preserve an unchanged key but require a new key when the connection changes", async () => {
  sqlite.prepare("INSERT INTO system_setting (name, value) VALUES (?, ?)").run(
    "instance/settings/AI",
    JSON.stringify({
      providers: [{
        id: "provider-1",
        title: "Original",
        type: 1,
        endpoint: "https://api.example.com/v1",
        apiKey: "sk-original-secret",
      }],
    }),
  );

  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response(JSON.stringify({ data: [{ id: "model-a" }] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  try {
    const unchanged = await request("/api/v1/instance/settings/AI", {
      method: "PATCH",
      ...asUser("admin", {
        setting: {
          name: "instance/settings/AI",
          aiSetting: {
            providers: [{
              id: "provider-1",
              title: "Renamed",
              type: 1,
              endpoint: "https://api.example.com/v1",
              apiKey: "",
            }],
          },
        },
      }),
    });
    assert.equal(unchanged.status, 200);
    assert.equal(calls, 0);
    assert.equal(
      sqlite.prepare("SELECT value FROM system_setting WHERE name = 'instance/settings/AI'").get().value.includes("sk-original-secret"),
      true,
    );

    const changedWithoutKey = await request("/api/v1/instance/settings/AI", {
      method: "PATCH",
      ...asUser("admin", {
        setting: {
          name: "instance/settings/AI",
          aiSetting: {
            providers: [{
              id: "provider-1",
              title: "Renamed",
              type: 1,
              endpoint: "https://new-api.example.com/v1",
              apiKey: "",
            }],
          },
        },
      }),
    });
    assert.equal(changedWithoutKey.status, 400);
    assert.equal(
      JSON.parse(sqlite.prepare("SELECT value FROM system_setting WHERE name = 'instance/settings/AI'").get().value).providers[0].endpoint,
      "https://api.example.com/v1",
    );

    const changedWithKey = await request("/api/v1/instance/settings/AI", {
      method: "PATCH",
      ...asUser("admin", {
        setting: {
          name: "instance/settings/AI",
          aiSetting: {
            providers: [{
              id: "provider-1",
              title: "Renamed",
              type: 1,
              endpoint: "https://new-api.example.com/v1",
              apiKey: "sk-new-secret",
            }],
          },
        },
      }),
    });
    assert.equal(changedWithKey.status, 200);
    assert.equal(calls, 1);
    assert.equal(
      sqlite.prepare("SELECT value FROM system_setting WHERE name = 'instance/settings/AI'").get().value.includes("sk-new-secret"),
      true,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("AI provider type catalog is available only to administrators and matches 26.11.3", async () => {
  const anonymous = await request("/api/v1/ai/providerTypes");
  assert.equal(anonymous.status, 401);

  const forbidden = await request("/api/v1/ai/providerTypes", asUser("alice"));
  assert.equal(forbidden.status, 403);

  const response = await request("/api/v1/ai/providerTypes", asUser("admin"));
  assert.equal(response.status, 200);
  const { providerTypes } = await response.json();
  assert.deepEqual(providerTypes.map((provider) => provider.type), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(providerTypes.length, 8);
  assert.equal(providerTypes[0].apiKeyRequired, true);
  assert.equal(providerTypes[5].local, true);
  assert.equal(providerTypes[5].apiKeyRequired, false);
  assert.equal(providerTypes[6].defaultEndpoint, "");
  assert.ok(providerTypes[0].capabilities.some((capability) => capability.kind === "TEXT_GENERATION"));
  assert.ok(providerTypes[0].capabilities.some((capability) => capability.kind === "TRANSCRIPTION"));
  assert.ok(providerTypes[2].capabilities.every((capability) => capability.kind !== "TRANSCRIPTION"));
});

test("AI provider model listing is admin-only, sorted, bounded and does not follow redirects", async () => {
  sqlite.prepare("INSERT INTO system_setting (name, value) VALUES (?, ?)").run(
    "instance/settings/AI",
    JSON.stringify({
      providers: [{
        id: "openai-main",
        title: "OpenAI",
        type: 1,
        endpoint: "https://api.example.com/v1",
        apiKey: "sk-provider-secret",
      }],
    }),
  );

  const originalFetch = globalThis.fetch;
  let captured;
  globalThis.fetch = async (input, init) => {
    captured = { url: String(input), init };
    return new Response(JSON.stringify({
      data: [{ id: "zeta-model" }, { id: "alpha-model" }, { id: "alpha-model" }],
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };

  try {
    const anonymous = await request("/api/v1/ai/providers/openai-main/models");
    assert.equal(anonymous.status, 401);
    const forbidden = await request("/api/v1/ai/providers/openai-main/models", asUser("alice"));
    assert.equal(forbidden.status, 403);

    const response = await request("/api/v1/ai/providers/openai-main/models", asUser("admin"));
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).models, ["alpha-model", "zeta-model"]);
    assert.equal(captured.url, "https://api.example.com/v1/models");
    assert.equal(captured.init.redirect, "manual");
    assert.equal(captured.init.headers.get("Authorization"), "Bearer sk-provider-secret");
    assert.equal(captured.init.headers.has("Cookie"), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("AI provider model listing rejects private endpoints and never follows provider redirects", async () => {
  sqlite.prepare("INSERT INTO system_setting (name, value) VALUES (?, ?)").run(
    "instance/settings/AI",
    JSON.stringify({
      providers: [
        { id: "local", title: "Local", type: 6, endpoint: "http://127.0.0.1:11434/v1", apiKey: "" },
        { id: "redirect", title: "Redirect", type: 1, endpoint: "https://api.example.com/v1", apiKey: "sk-provider-secret" },
      ],
    }),
  );

  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response("", { status: 302, headers: { Location: "https://attacker.example/collect" } });
  };

  try {
    const local = await request("/api/v1/ai/providers/local/models", asUser("admin"));
    assert.equal(local.status, 400);
    assert.match((await local.json()).message, /private network/);
    assert.equal(calls, 0);

    const redirected = await request("/api/v1/ai/providers/redirect/models", asUser("admin"));
    assert.equal(redirected.status, 502);
    assert.match((await redirected.json()).message, /redirected/);
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("AI provider model listing supports Gemini model filtering and API-key header", async () => {
  sqlite.prepare("INSERT INTO system_setting (name, value) VALUES (?, ?)").run(
    "instance/settings/AI",
    JSON.stringify({
      providers: [{
        id: "gemini-main",
        title: "Gemini",
        type: 2,
        endpoint: "",
        apiKey: "gemini-secret",
      }],
    }),
  );

  const originalFetch = globalThis.fetch;
  let captured;
  globalThis.fetch = async (input, init) => {
    captured = { url: String(input), init };
    return new Response(JSON.stringify({
      models: [
        { name: "models/gemini-2.5-flash", supportedGenerationMethods: ["generateContent"] },
        { name: "models/text-embedding-004", supportedGenerationMethods: ["embedContent"] },
      ],
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };

  try {
    const response = await request("/api/v1/ai/providers/gemini-main/models", asUser("admin"));
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).models, ["gemini-2.5-flash"]);
    assert.equal(captured.url, "https://generativelanguage.googleapis.com/v1beta/models");
    assert.equal(captured.init.headers.get("x-goog-api-key"), "gemini-secret");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("AI provider model listing rejects unknown types and missing required keys", async () => {
  sqlite.prepare("INSERT INTO system_setting (name, value) VALUES (?, ?)").run(
    "instance/settings/AI",
    JSON.stringify({
      providers: [
        { id: "unknown", title: "Unknown", type: 99, endpoint: "https://api.example.com", apiKey: "" },
        { id: "missing-key", title: "OpenAI", type: 1, endpoint: "https://api.openai.com/v1", apiKey: "" },
      ],
    }),
  );

  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response(JSON.stringify({ data: [] }), { status: 200 });
  };

  try {
    const unknown = await request("/api/v1/ai/providers/unknown/models", asUser("admin"));
    assert.equal(unknown.status, 400);
    assert.match((await unknown.json()).message, /Unsupported/);

    const missingKey = await request("/api/v1/ai/providers/missing-key/models", asUser("admin"));
    assert.equal(missingKey.status, 400);
    assert.match((await missingKey.json()).message, /requires an API key/);
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("OpenAI-compatible transcription uses the configured provider and keeps credentials server-side", async () => {
  sqlite.prepare("INSERT INTO system_setting (name, value) VALUES (?, ?)").run(
    "instance/settings/AI",
    JSON.stringify({
      providers: [{
        id: "openai-transcribe",
        title: "OpenAI",
        type: 1,
        endpoint: "https://api.example.com/v1",
        apiKey: "sk-transcription-secret",
      }],
      transcription: {
        providerId: "openai-transcribe",
        model: "whisper-1",
        language: "en",
        prompt: "Names: Alice, Bob",
      },
    }),
  );

  const originalFetch = globalThis.fetch;
  let captured;
  globalThis.fetch = async (input, init) => {
    captured = { url: String(input), init };
    return new Response(JSON.stringify({ text: "Hello from the audio." }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  try {
    const response = await request("/api/v1/ai:transcribe", {
      method: "POST",
      ...asUser("alice", {
        audio: {
          content: Buffer.from("fake audio bytes").toString("base64"),
          filename: "voice.wav",
          contentType: "audio/wav",
        },
      }),
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { text: "Hello from the audio." });
    assert.equal(captured.url, "https://api.example.com/v1/audio/transcriptions");
    assert.equal(captured.init.method, "POST");
    assert.equal(captured.init.redirect, "manual");
    assert.equal(captured.init.headers.get("Authorization"), "Bearer sk-transcription-secret");
    const form = captured.init.body;
    assert.equal(form.get("model"), "whisper-1");
    assert.equal(form.get("language"), "en");
    assert.equal(form.get("prompt"), "Names: Alice, Bob");
    assert.equal(form.get("file").name, "voice.wav");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Gemini transcription sends inline audio and reads generated transcription text", async () => {
  sqlite.prepare("INSERT INTO system_setting (name, value) VALUES (?, ?)").run(
    "instance/settings/AI",
    JSON.stringify({
      providers: [{
        id: "gemini-transcribe",
        title: "Gemini",
        type: 2,
        endpoint: "",
        apiKey: "gemini-transcription-secret",
      }],
      transcription: {
        providerId: "gemini-transcribe",
        model: "gemini-2.5-flash",
        language: "zh",
        prompt: "Keep product names unchanged",
      },
    }),
  );

  const originalFetch = globalThis.fetch;
  let captured;
  globalThis.fetch = async (input, init) => {
    captured = { url: String(input), init };
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: "你好，世界。" }] } }],
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };

  try {
    const response = await request("/api/v1/ai:transcribe", {
      method: "POST",
      ...asUser("alice", {
        audio: {
          content: Buffer.from("audio").toString("base64"),
          filename: "voice.wav",
          contentType: "audio/wav",
        },
      }),
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { text: "你好，世界。" });
    assert.equal(captured.url, "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent");
    assert.equal(captured.init.headers.get("x-goog-api-key"), "gemini-transcription-secret");
    const body = JSON.parse(captured.init.body);
    assert.ok(body.contents[0].parts.some((part) => part.inline_data?.mime_type === "audio/wav"));
    assert.ok(body.contents[0].parts.some((part) => part.text?.includes("Transcribe in this language: zh")));
    assert.ok(body.contents[0].parts.some((part) => part.text?.includes("Keep product names unchanged")));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("AI tag suggestions use the configured OpenAI provider and only return valid candidate tags", async () => {
  sqlite.prepare("INSERT INTO system_setting (name, value) VALUES (?, ?)").run(
    "instance/settings/AI",
    JSON.stringify({
      providers: [{
        id: "openai-text",
        title: "OpenAI",
        type: 1,
        endpoint: "https://api.example.com/v1",
        apiKey: "sk-text-secret",
      }],
      textGeneration: {
        providerId: "openai-text",
        model: "gpt-4.1-mini",
      },
    }),
  );

  const originalFetch = globalThis.fetch;
  let captured;
  globalThis.fetch = async (input, init) => {
    captured = { url: String(input), init };
    return new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({ tags: ["work", "existing", "new-tag", "C++", "🏳️‍🌈", "1️⃣"] }) } }],
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };

  try {
    const response = await request("/api/v1/ai:suggestTags", {
      method: "POST",
      ...asUser("alice", {
        content: ["A note about the project. #existing #👩‍💻 `#inline`", "```md", "#fenced", "```"].join("\n"),
        candidateTags: ["work", "existing", "personal", "has space", "C++", "🏳️‍🌈", "1️⃣", "a".repeat(257)],
      }),
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { tags: ["work", "C++", "🏳️‍🌈"] });
    assert.equal(captured.url, "https://api.example.com/v1/chat/completions");
    assert.equal(captured.init.headers.get("Authorization"), "Bearer sk-text-secret");
    const requestBody = JSON.parse(captured.init.body);
    assert.equal(requestBody.model, "gpt-4.1-mini");
    const prompt = JSON.parse(requestBody.messages[1].content);
    assert.deepEqual(prompt.existingTags, ["existing", "👩‍💻"]);
    assert.deepEqual(prompt.candidateTags, ["work", "personal", "C++", "🏳️‍🌈", "1️⃣"]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Gemini text generation uses its API key header and returns generated tag suggestions", async () => {
  sqlite.prepare("INSERT INTO system_setting (name, value) VALUES (?, ?)").run(
    "instance/settings/AI",
    JSON.stringify({
      providers: [{
        id: "gemini-text",
        title: "Gemini",
        type: 2,
        endpoint: "",
        apiKey: "gemini-text-secret",
      }],
      textGeneration: {
        providerId: "gemini-text",
        model: "gemini-2.5-flash",
      },
    }),
  );

  const originalFetch = globalThis.fetch;
  let captured;
  globalThis.fetch = async (input, init) => {
    captured = { url: String(input), init };
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify({ tags: ["reading", "notes"] }) }] } }],
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };

  try {
    const response = await request("/api/v1/ai:suggestTags", {
      method: "POST",
      ...asUser("alice", {
        content: "A short note about a book.",
        candidateTags: ["reading", "books"],
      }),
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { tags: ["reading"] });
    assert.equal(captured.url, "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent");
    assert.equal(captured.init.headers.get("x-goog-api-key"), "gemini-text-secret");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("AI tag suggestions are rate limited per user and hour", async () => {
  sqlite.prepare("INSERT INTO system_setting (name, value) VALUES (?, ?)").run(
    "instance/settings/AI",
    JSON.stringify({
      providers: [{
        id: "openai-text",
        title: "OpenAI",
        type: 1,
        endpoint: "https://api.example.com/v1",
        apiKey: "sk-text-secret",
      }],
      textGeneration: { providerId: "openai-text", model: "gpt-4.1-mini" },
    }),
  );
  const aliceId = sqlite.prepare("SELECT id FROM user WHERE username = 'alice'").get().id;
  const windowStart = Math.floor(Math.floor(Date.now() / 1000) / 3600) * 3600;
  sqlite.prepare("INSERT INTO ai_suggest_tag_rate_limits (user_id, window_start, request_count) VALUES (?, ?, 30)")
    .run(String(aliceId), windowStart);

  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response(JSON.stringify({ choices: [{ message: { content: '{"tags":["work"]}' } }] }), { status: 200 });
  };
  try {
    const response = await request("/api/v1/ai:suggestTags", {
      method: "POST",
      ...asUser("alice", { content: "A memo about work." }),
    });
    assert.equal(response.status, 429);
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("instance profile exposes AI feature readiness without exposing provider configuration", async () => {
  sqlite.prepare("INSERT INTO system_setting (name, value) VALUES (?, ?)").run(
    "instance/settings/AI",
    JSON.stringify({
      providers: [{
        id: "openai-text",
        title: "OpenAI",
        type: 1,
        endpoint: "https://api.example.com/v1",
        apiKey: "sk-profile-secret",
      }],
      transcription: { providerId: "openai-text", model: "whisper-1", language: "", prompt: "" },
      textGeneration: { providerId: "openai-text", model: "gpt-4.1-mini" },
    }),
  );

  const response = await request("/api/v1/instance/profile", asUser("alice"));
  assert.equal(response.status, 200);
  const profile = await response.json();
  assert.deepEqual(profile.aiFeatures, { transcription: true, tagSuggestions: true });
  assert.equal(JSON.stringify(profile).includes("sk-profile-secret"), false);
  assert.equal(JSON.stringify(profile).includes("api.example.com"), false);

  const anonymous = await request("/api/v1/instance/profile");
  assert.equal(anonymous.status, 200);
  assert.equal("aiFeatures" in await anonymous.json(), false);
});

test("ordinary users cannot change their own account status", async () => {
  const response = await request("/api/v1/users/alice", { method: "PATCH", ...asUser("alice", { rowStatus: "ARCHIVED" }) });
  assert.equal(response.status, 403);
  assert.equal(sqlite.prepare("SELECT row_status FROM user WHERE id=2").get().row_status, "NORMAL");
});

test("ordinary users cannot promote themselves", async () => {
  const response = await request("/api/v1/users/alice", { method: "PATCH", ...asUser("alice", { role: "ADMIN" }) });
  assert.equal(response.status, 403);
  assert.equal(sqlite.prepare("SELECT role FROM user WHERE id=2").get().role, "USER");
});

test("administrators can disable and restore users, but disabled JWTs cannot restore themselves", async () => {
  const archived = await request("/api/v1/users/alice", { method: "PATCH", ...asUser("admin", { rowStatus: "ARCHIVED" }) });
  assert.equal(archived.status, 200);
  const selfRestore = await request("/api/v1/users/alice", { method: "PATCH", ...asUser("alice", { rowStatus: "NORMAL" }) });
  assert.equal(selfRestore.status, 401);
  assert.equal((await request("/api/v1/auth/refresh", { method: "POST", ...asCookie("alice") })).status, 401);
  const restored = await request("/api/v1/users/alice", { method: "PATCH", ...asUser("admin", { rowStatus: "NORMAL" }) });
  assert.equal(restored.status, 200);
  assert.equal((await request("/api/v1/auth/me", asUser("alice"))).status, 200);
});

test("invalid account status is rejected without updating the user", async () => {
  const response = await request("/api/v1/users/alice", { method: "PATCH", ...asUser("admin", { rowStatus: "invalid" }) });
  assert.equal(response.status, 400);
  assert.equal(sqlite.prepare("SELECT row_status FROM user WHERE id=2").get().row_status, "NORMAL");
});

for (const state of ["archived", "deleted"]) {
  test(`${state} accounts lose both required and optional JWT authentication`, async () => {
    sqlite.exec(state === "archived" ? "UPDATE user SET row_status='ARCHIVED' WHERE id=2" : "DELETE FROM user WHERE id=2");
    assert.equal((await request("/api/v1/auth/me", asUser("alice"))).status, 401);
    const response = await request("/api/v1/memos", asUser("alice"));
    assert.equal(response.status, 200);
    const { memos } = await response.json();
    assert.deepEqual(memos.map((memo) => memo.visibility), ["PUBLIC"]);
  });
}

test("demoted administrator JWTs cannot retain privileged access or create users when registration is disabled", async () => {
  sqlite.exec(`UPDATE user SET role='USER' WHERE id=1;
    INSERT INTO system_setting (name, value) VALUES ('instance/settings/GENERAL', '{"disallowUserRegistration":true}');`);
  const update = await request("/api/v1/users/alice", { method: "PATCH", ...asUser("admin", { rowStatus: "ARCHIVED" }) });
  assert.equal(update.status, 403);
  const create = await request("/api/v1/users", {
    method: "POST",
    ...asUser("admin", { username: "newuser", password: "unused-password" }),
  });
  assert.equal(create.status, 403);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM user").get().count, 3);
});

test("SSO sign-in only exchanges authorization codes for this instance callback URI", async () => {
  addOAuthProvider();
  const mock = mockOAuthProvider("external-subject");
  try {
    const invalidRedirectUris = [
      "https://evil.test/auth/callback",
      "https://memos.test/other",
      "https://memos.test/auth/callback?next=https://evil.test",
      "https://memos.test/auth/callback#fragment",
      "https://user@memos.test/auth/callback",
      "/auth/callback",
    ];

    for (const redirectUri of invalidRedirectUris) {
      const response = await request("/api/v1/auth/signin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ssoCredentials: {
            idpName: "test-idp",
            code: "authorization-code",
            redirectUri,
          },
        }),
      });
      assert.equal(response.status, 400, redirectUri);
      assert.equal(mock.tokenExchanges, 0, redirectUri);
    }

    const accepted = await request("/api/v1/auth/signin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ssoCredentials: {
          idpName: "test-idp",
          code: "authorization-code",
          redirectUri: "https://memos.test/auth/callback",
        },
      }),
    });
    assert.equal(accepted.status, 200);
    assert.equal(mock.tokenExchanges, 1);
    assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM user_identity WHERE provider = 'test-idp'").get().count, 1);
  } finally {
    mock.restore();
  }
});

test("SSO account linking rejects a callback URI from another origin before token exchange", async () => {
  addOAuthProvider();
  const mock = mockOAuthProvider("external-subject");
  try {
    const response = await request("/api/v1/users/alice/linkedIdentities", {
      method: "POST",
      ...asUser("alice", {
        idpName: "test-idp",
        code: "authorization-code",
        redirectUri: "https://evil.test/auth/callback",
      }),
    });
    assert.equal(response.status, 400);
    assert.equal(mock.tokenExchanges, 0);
    assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM user_identity").get().count, 0);
  } finally {
    mock.restore();
  }
});

test("SSO cannot provision a new account when registration is disabled but existing linked identities can sign in", async () => {
  addOAuthProvider();
  sqlite.exec(`
    INSERT INTO system_setting (name, value)
    VALUES ('instance/settings/GENERAL', '{"disallowUserRegistration":true}');
    INSERT INTO user_identity (user_id, provider, extern_uid)
    VALUES (2, 'test-idp', 'alice-external');
  `);

  const blockedMock = mockOAuthProvider("new-external-user");
  try {
    const blocked = await request("/api/v1/auth/signin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ssoCredentials: {
          idpName: "test-idp",
          code: "authorization-code",
          redirectUri: "https://memos.test/auth/callback",
        },
      }),
    });
    assert.equal(blocked.status, 403);
    assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM user").get().count, 3);
    assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM user_identity WHERE extern_uid = 'new-external-user'").get().count, 0);
  } finally {
    blockedMock.restore();
  }

  const linkedMock = mockOAuthProvider("alice-external");
  try {
    const existing = await request("/api/v1/auth/signin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ssoCredentials: {
          idpName: "test-idp",
          code: "authorization-code",
          redirectUri: "https://memos.test/auth/callback",
        },
      }),
    });
    assert.equal(existing.status, 200);
    assert.equal((await existing.json()).user.name, "users/alice");
  } finally {
    linkedMock.restore();
  }
});


for (const state of ["archived", "deleted"]) {
  test(`${state} accounts cannot use refresh cookies to download protected, private, or unattached files`, async () => {
    const protectedPath = addAttachment();
    const privatePath = addAttachment({ uid: "private", memoId: 3 });
    const unattachedPath = addAttachment({ uid: "unattached", memoId: null });
    assert.equal((await request(protectedPath, asCookie("alice"))).status, 200);
    sqlite.exec(state === "archived" ? "UPDATE user SET row_status='ARCHIVED' WHERE id=2" : "DELETE FROM user WHERE id=2");
    for (const path of [protectedPath, privatePath, unattachedPath]) {
      const response = await request(path, asCookie("alice"));
      assert.ok([401, 403].includes(response.status));
    }
  });
}

test("demoted administrators cannot use old refresh-cookie roles to read other users' unattached files", async () => {
  const path = addAttachment({ memoId: null });
  assert.equal((await request(path, asCookie("admin"))).status, 200);
  sqlite.exec("UPDATE user SET role='USER' WHERE id=1");
  assert.equal((await request(path, asCookie("admin"))).status, 403);
});

test("SPACE attachments require active space membership and never accept share tokens", async () => {
  sqlite.exec(`
    INSERT INTO space (id, uid, title) VALUES (1, 'team', 'Team');
    INSERT INTO space_member (space_id, user_id, status, role) VALUES (1, 2, 'ACTIVE', 'USER');
    INSERT INTO memo (id, uid, creator_id, content, visibility, space_id) VALUES (4, 'spacememo', 2, 'space fixture', 'SPACE', 1);
  `);
  const path = addAttachment({ uid: "spacefile", memoId: 4 });
  assert.equal((await request(path)).status, 401);
  assert.equal((await request(path, asCookie("bob"))).status, 403);
  assert.equal((await request(path, asCookie("alice"))).status, 200);
  sqlite.exec("INSERT INTO memo_share (uid, memo_id, creator_id) VALUES ('space-share', 4, 2)");
  assert.equal((await request(`${path}?share_token=space-share`)).status, 401);
});

test("active owners retain private file access without cacheable authenticated responses", async () => {
  const response = await request(addAttachment({ memoId: 3 }), asCookie("alice"));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
});

for (const mime of [
  "text/html",
  "text/html; charset=utf-8",
  "TEXT/HTML",
  "image/svg+xml; charset=utf-8",
  "text/xml",
  "application/xhtml+xml",
  "application/unknown",
]) {
  test(`active content or unknown MIME ${mime} is forced to a safe download`, async () => {
    const response = await request(addAttachment({ mime, memoId: 1 }));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Content-Type"), "application/octet-stream");
    assert.match(response.headers.get("Content-Disposition"), /^attachment;/);
    assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff");
    assert.equal(response.headers.get("Content-Security-Policy"), "sandbox; default-src 'none'");
  });
}

for (const [mime, expected] of [
  ["IMAGE/PNG; charset=binary", "image/png"],
  ["audio/webm; codecs=opus", "audio/webm"],
  ["video/mp4", "video/mp4"],
  ["application/pdf", "application/pdf"],
  ["text/plain; charset=utf-8", "text/plain"],
]) {
  test(`safe MIME ${mime} remains available for inline preview`, async () => {
    const response = await request(addAttachment({ mime, memoId: 1 }));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Content-Type"), expected);
    assert.equal(response.headers.get("Content-Disposition"), null);
    assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff");
  });
}

test("partial file responses retain download protection and encode untrusted filenames", async () => {
  const path = addAttachment({ mime: "text/html; charset=utf-8", memoId: 1, filename: '笔记";\r\nX-Injected: yes.html' });
  const response = await request(path, { headers: { Range: "bytes=0-3" } });
  assert.equal(response.status, 206);
  assert.equal(await response.text(), "harm");
  assert.equal(response.headers.get("Content-Type"), "application/octet-stream");
  assert.match(response.headers.get("Content-Disposition"), /^attachment; filename="download"; filename\*=UTF-8''/);
  assert.ok(!/[\r\n]/.test(response.headers.get("Content-Disposition")));
  assert.equal(response.headers.get("X-Injected"), null);
  assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff");
});

test("public attachments and valid private share links remain accessible anonymously", async () => {
  const publicPath = addAttachment({ memoId: 1 });
  const privatePath = addAttachment({ uid: "sharedfile", memoId: 3 });
  sqlite.exec("INSERT INTO memo_share (uid, memo_id, creator_id) VALUES ('validshare', 3, 2)");
  assert.equal((await request(publicPath)).status, 200);
  assert.equal((await request(privatePath)).status, 401);
  const shared = await request(`${privatePath}?share_token=validshare`);
  assert.equal(shared.status, 200);
  assert.equal(shared.headers.get("Cache-Control"), "private, no-store");
  sqlite.exec("UPDATE memo_share SET expires_ts=1 WHERE uid='validshare'");
  assert.equal((await request(`${privatePath}?share_token=validshare`)).status, 401);
});


test("SPACE attachment metadata requires active Space membership", async () => {
  sqlite.exec("INSERT INTO space (id, uid, title) VALUES (1, 'team', 'Team'); INSERT INTO space_member (space_id, user_id, status, role) VALUES (1, 2, 'ACTIVE', 'USER'); INSERT INTO memo (id, uid, creator_id, content, visibility, space_id) VALUES (4, 'space-metadata', 2, 'space fixture', 'SPACE', 1);");
  addAttachment({ uid: "space-metadata-file", memoId: 4 });
  assert.equal((await request("/api/v1/attachments/space-metadata-file")).status, 401);
  assert.equal((await request("/api/v1/attachments/space-metadata-file", asUser("bob"))).status, 403);
  assert.equal((await request("/api/v1/attachments/space-metadata-file", asUser("alice"))).status, 200);
  assert.equal((await request("/api/v1/attachments/space-metadata-file", asUser("admin"))).status, 200);
});

test("Space-filtered attachment library respects Space placement and memo visibility", async () => {
  sqlite.exec(`
    INSERT INTO space (id, uid, title) VALUES (1, 'team', 'Team');
    INSERT INTO space_member (space_id, user_id, status, role) VALUES (1, 2, 'ACTIVE', 'USER');
    INSERT INTO memo (id, uid, creator_id, content, visibility, space_id) VALUES
      (4, 'space-public', 2, 'public in space', 'PUBLIC', 1),
      (5, 'space-private-audience', 2, 'space audience', 'SPACE', 1),
      (6, 'outside-space', 2, 'not in space', 'PUBLIC', NULL);
  `);
  addAttachment({ uid: "space-public-file", memoId: 4 });
  addAttachment({ uid: "space-member-file", memoId: 5 });
  addAttachment({ uid: "other-space-file", memoId: 6 });

  const filter = encodeURIComponent('space == "spaces/team"');
  const alice = await request(`/api/v1/attachments?filter=${filter}`, asUser("alice"));
  assert.equal(alice.status, 200);
  assert.deepEqual((await alice.json()).attachments.map((item) => item.name).sort(), [
    "attachments/space-member-file",
    "attachments/space-public-file",
  ]);

  const bob = await request(`/api/v1/attachments?filter=${filter}`, asUser("bob"));
  assert.equal(bob.status, 200);
  assert.deepEqual((await bob.json()).attachments.map((item) => item.name), ["attachments/space-public-file"]);

  const malformed = await request("/api/v1/attachments?filter=space%20%3D%3D%20%22spaces%2Fteam%22%20%7C%7C%20true", asUser("alice"));
  assert.equal(malformed.status, 400);
});

test("creator-filtered attachment library follows memo authors and preserves own unused files", async () => {
  sqlite.exec(`
    INSERT INTO memo (id, uid, creator_id, content, visibility) VALUES
      (4, 'alice-public-memo', 2, 'Alice public memo', 'PUBLIC'),
      (5, 'bob-public-memo', 3, 'Bob public memo', 'PUBLIC');
  `);
  addAttachment({ uid: "alice-memo-file", memoId: 4 });
  addAttachment({ uid: "bob-memo-file", memoId: 5 });
  addAttachment({ uid: "alice-unused-file", memoId: null, creatorId: 2 });

  const filter = encodeURIComponent('creator == "users/alice"');
  const alice = await request(`/api/v1/attachments?filter=${filter}`, asUser("alice"));
  assert.equal(alice.status, 200);
  assert.deepEqual((await alice.json()).attachments.map((item) => item.name).sort(), [
    "attachments/alice-memo-file",
    "attachments/alice-unused-file",
  ]);

  const bob = await request(`/api/v1/attachments?filter=${filter}`, asUser("bob"));
  assert.equal(bob.status, 200);
  assert.deepEqual((await bob.json()).attachments.map((item) => item.name), ["attachments/alice-memo-file"]);

  const malformed = await request("/api/v1/attachments?filter=creator%20%3D%3D%20%22users%2Falice%22%20%7C%7C%20true", asUser("alice"));
  assert.equal(malformed.status, 400);
});

test("Space placement never grants its former author access to a SPACE-audience memo", async () => {
  sqlite.exec("INSERT INTO space (id, uid, title) VALUES (1, 'team', 'Team'); INSERT INTO space_member (space_id, user_id, status, role) VALUES (1, 2, 'ACTIVE', 'USER'); INSERT INTO memo (id, uid, creator_id, content, visibility, space_id) VALUES (4, 'former-member-space-memo', 2, 'space fixture', 'SPACE', 1);");
  const path = addAttachment({ uid: "former-member-space-file", memoId: 4 });
  assert.equal((await request("/api/v1/memos/former-member-space-memo", asUser("alice"))).status, 200);
  sqlite.exec("DELETE FROM space_member WHERE space_id=1 AND user_id=2");

  assert.equal((await request("/api/v1/memos/former-member-space-memo", asUser("alice"))).status, 403);
  assert.equal((await request("/api/v1/attachments/former-member-space-file", asUser("alice"))).status, 403);
  assert.equal((await request(path, asCookie("alice"))).status, 403);
  const listed = await request("/api/v1/memos", asUser("alice"));
  const { memos } = await listed.json();
  assert.ok(!memos.some((memo) => memo.name === "memos/former-member-space-memo"));
  const attachmentList = await request("/api/v1/attachments", asUser("alice"));
  const { attachments } = await attachmentList.json();
  assert.ok(!attachments.some((attachment) => attachment.name === "attachments/former-member-space-file"));
});

test("instance administrators can read a Space memo by name but do not inherit Space collection access", async () => {
  sqlite.exec("INSERT INTO space (id, uid, title) VALUES (1, 'team', 'Team'); INSERT INTO space_member (space_id, user_id, status, role) VALUES (1, 2, 'ACTIVE', 'USER'); INSERT INTO memo (id, uid, creator_id, content, visibility, space_id) VALUES (4, 'admin-point-read', 2, 'space fixture', 'SPACE', 1);");
  assert.equal((await request("/api/v1/memos/admin-point-read", asUser("admin"))).status, 200);
  const listed = await request("/api/v1/memos", asUser("admin"));
  const { memos } = await listed.json();
  assert.ok(!memos.some((memo) => memo.name === "memos/admin-point-read"));
});

test("assigned PUBLIC or PROTECTED memos are readable to non-members but do not grant participation or Space metadata", async () => {
  sqlite.exec("INSERT INTO space (id, uid, title) VALUES (1, 'team', 'Team'); INSERT INTO space_member (space_id, user_id, status, role) VALUES (1, 2, 'ACTIVE', 'USER'); INSERT INTO memo (id, uid, creator_id, content, visibility, space_id) VALUES (4, 'protected-space-memo', 2, 'space fixture', 'PROTECTED', 1);");
  const filePath = addAttachment({ uid: "protected-space-file", memoId: 4 });
  const memoResponse = await request("/api/v1/memos/protected-space-memo", asUser("bob"));
  assert.equal(memoResponse.status, 200);
  const memo = await memoResponse.json();
  assert.equal(memo.space, undefined);
  assert.equal((await request("/api/v1/attachments/protected-space-file", asUser("bob"))).status, 200);
  assert.equal((await request(filePath, asUser("bob"))).status, 200);

  const comment = await request("/api/v1/memos/protected-space-memo/comments", {
    method: "POST",
    ...asUser("bob", { content: "non-member comment" }),
  });
  assert.equal(comment.status, 403);

  const reaction = await request("/api/v1/memos/protected-space-memo/reactions", {
    method: "POST",
    ...asUser("bob", { reactionType: "LIKE" }),
  });
  assert.equal(reaction.status, 403);
});

test("Space comments keep their own audience and placement instead of inheriting the parent memo", async () => {
  sqlite.exec("INSERT INTO space (id, uid, title) VALUES (1, 'team', 'Team'); INSERT INTO space_member (space_id, user_id, status, role) VALUES (1, 2, 'ACTIVE', 'USER'); INSERT INTO memo (id, uid, creator_id, content, visibility, space_id) VALUES (4, 'space-parent', 2, 'space parent', 'SPACE', 1);");

  const privateComment = await request("/api/v1/memos/space-parent/comments", {
    method: "POST",
    ...asUser("alice", { content: "independent private comment" }),
  });
  assert.equal(privateComment.status, 200);
  const privateMemo = await privateComment.json();
  assert.equal(privateMemo.visibility, "PRIVATE");
  assert.equal(privateMemo.space, undefined);

  const spaceComment = await request("/api/v1/memos/space-parent/comments", {
    method: "POST",
    ...asUser("alice", { content: "explicit Space comment", visibility: "SPACE", space: "spaces/team" }),
  });
  assert.equal(spaceComment.status, 200);
  const sharedMemo = await spaceComment.json();
  assert.equal(sharedMemo.visibility, "SPACE");
  assert.equal(sharedMemo.space, "spaces/team");
  const commentUid = sharedMemo.name.split("/").pop();
  const stored = sqlite.prepare("SELECT space_id FROM memo WHERE uid=?").get(commentUid);
  assert.equal(stored.space_id, 1);
});

test("a removed author may withdraw a SPACE memo but cannot edit its content in place", async () => {
  sqlite.exec("INSERT INTO space (id, uid, title) VALUES (1, 'team', 'Team'); INSERT INTO space_member (space_id, user_id, status, role) VALUES (1, 2, 'ACTIVE', 'USER'); INSERT INTO memo (id, uid, creator_id, content, visibility, space_id) VALUES (4, 'withdraw-space-memo', 2, 'space fixture', 'SPACE', 1);");
  sqlite.exec("DELETE FROM space_member WHERE space_id=1 AND user_id=2");

  const edit = await request("/api/v1/memos/withdraw-space-memo?updateMask=content", {
    method: "PATCH",
    ...asUser("alice", { content: "unauthorized edit" }),
  });
  assert.equal(edit.status, 403);
  assert.equal(sqlite.prepare("SELECT content FROM memo WHERE id=4").get().content, "space fixture");

  const withdraw = await request("/api/v1/memos/withdraw-space-memo?updateMask=space%2Cvisibility", {
    method: "PATCH",
    ...asUser("alice", { space: null, visibility: "PUBLIC" }),
  });
  assert.equal(withdraw.status, 200);
  const stored = sqlite.prepare("SELECT visibility, space_id FROM memo WHERE id=4").get();
  assert.equal(stored.visibility, "PUBLIC");
  assert.equal(stored.space_id, null);
});


test("Space routes enforce active membership, invitation acceptance and last-admin governance", async () => {
  const created = await request("/api/v1/spaces", {
    method: "POST",
    ...asUser("alice", {
      spaceId: "governance",
      space: { title: " Team notes ", description: " Shared work " },
    }),
  });
  assert.equal(created.status, 200);
  const space = await created.json();
  assert.equal(space.name, "spaces/governance");
  assert.equal(space.title, "Team notes");
  assert.equal(space.description, "Shared work");
  assert.equal(space.currentUserRole, 1);
  assert.equal(space.memberCount, 1);

  const duplicate = await request("/api/v1/spaces", {
    method: "POST",
    ...asUser("alice", { spaceId: "governance", space: { title: "Duplicate" } }),
  });
  assert.equal(duplicate.status, 409);
  assert.equal((await request("/api/v1/spaces/governance", asUser("bob"))).status, 404);
  assert.deepEqual((await (await request("/api/v1/spaces", asUser("bob"))).json()).spaces, []);

  const invitation = await request("/api/v1/spaces/governance/invitations", {
    method: "POST",
    ...asUser("alice", { invitee: "users/bob", role: 2 }),
  });
  assert.equal(invitation.status, 200);
  const invitationBody = await invitation.json();
  assert.equal(invitationBody.name, "spaces/governance/invitations/bob");
  assert.equal(invitationBody.role, 2);

  const pendingSpaces = await request("/api/v1/spaces", asUser("bob"));
  assert.equal(pendingSpaces.status, 200);
  assert.deepEqual((await pendingSpaces.json()).spaces, []);
  assert.equal((await request("/api/v1/spaces/governance", asUser("bob"))).status, 404);
  const pendingMembers = await request("/api/v1/spaces/governance/members", asUser("alice"));
  assert.equal(pendingMembers.status, 200);
  assert.equal((await pendingMembers.json()).spaceMembers.length, 1);

  const inviteeList = await request("/api/v1/users/bob/spaceInvitations", asUser("bob"));
  assert.equal(inviteeList.status, 200);
  assert.deepEqual((await inviteeList.json()).spaceInvitations.map((item) => item.name), [invitationBody.name]);
  assert.equal((await request("/api/v1/users/alice/spaceInvitations", asUser("bob"))).status, 403);

  const inviteeRead = await request("/api/v1/spaces/governance/invitations/bob", asUser("bob"));
  assert.equal(inviteeRead.status, 200);
  assert.equal((await inviteeRead.json()).role, 2);
  assert.equal((await request("/api/v1/spaces/governance/invitations/bob", asUser("admin"))).status, 404);

  const pendingNonMemberList = await request("/api/v1/spaces/governance/invitations", asUser("bob"));
  assert.equal(pendingNonMemberList.status, 404);
  const invalidRole = await request("/api/v1/spaces/governance/invitations", {
    method: "POST",
    ...asUser("alice", { invitee: "users/admin", role: 99 }),
  });
  assert.equal(invalidRole.status, 400);

  const otherUserAccept = await request("/api/v1/spaces/governance/invitations/bob/accept", {
    method: "POST",
    ...asUser("alice", {}),
  });
  assert.equal(otherUserAccept.status, 403);
  const otherUserRevoke = await request("/api/v1/spaces/governance/invitations/bob", {
    method: "DELETE",
    ...asUser("bob", {}),
  });
  assert.equal(otherUserRevoke.status, 403);

  const accepted = await request("/api/v1/spaces/governance/invitations/bob/accept", {
    method: "POST",
    ...asUser("bob", {}),
  });
  assert.equal(accepted.status, 200);
  assert.equal((await accepted.json()).role, 2);
  assert.equal((await request("/api/v1/spaces/governance", asUser("bob"))).status, 200);

  const activeNonAdminList = await request("/api/v1/spaces/governance/invitations", asUser("bob"));
  assert.equal(activeNonAdminList.status, 403);

  const memberUpdate = await request("/api/v1/spaces/governance/members/alice", {
    method: "PATCH",
    ...asUser("bob", { role: 2 }),
  });
  assert.equal(memberUpdate.status, 403);
  const metadataUpdate = await request("/api/v1/spaces/governance", {
    method: "PATCH",
    ...asUser("bob", { title: "not allowed" }),
  });
  assert.equal(metadataUpdate.status, 403);
  const lastAdminDemotion = await request("/api/v1/spaces/governance/members/alice", {
    method: "PATCH",
    ...asUser("alice", { role: 2 }),
  });
  assert.equal(lastAdminDemotion.status, 400);

  const promoteBob = await request("/api/v1/spaces/governance/members/bob", {
    method: "PATCH",
    ...asUser("alice", { role: 1 }),
  });
  assert.equal(promoteBob.status, 200);
  const demoteAlice = await request("/api/v1/spaces/governance/members/alice", {
    method: "PATCH",
    ...asUser("alice", { role: 2 }),
  });
  assert.equal(demoteAlice.status, 200);
  const leaveAlice = await request("/api/v1/spaces/governance/members/alice", {
    method: "DELETE",
    ...asUser("alice", {}),
  });
  assert.equal(leaveAlice.status, 200);
  const lastAdminLeave = await request("/api/v1/spaces/governance/members/bob", {
    method: "DELETE",
    ...asUser("bob", {}),
  });
  assert.equal(lastAdminLeave.status, 400);
});

test("Space invitations can be read, declined and revoked; archived invitees remain administratively manageable", async () => {
  const created = await request("/api/v1/spaces", {
    method: "POST",
    ...asUser("alice", { spaceId: "invitation-life", space: { title: "Invitation lifecycle" } }),
  });
  assert.equal(created.status, 200);

  const inviteBob = () => request("/api/v1/spaces/invitation-life/invitations", {
    method: "POST",
    ...asUser("alice", { invitee: "users/bob", role: 1 }),
  });
  const first = await inviteBob();
  assert.equal(first.status, 200);
  const firstBody = await first.json();

  const decline = await request("/api/v1/spaces/invitation-life/invitations/bob/decline", {
    method: "POST",
    ...asUser("bob", {}),
  });
  assert.equal(decline.status, 200);
  assert.equal((await request("/api/v1/spaces/invitation-life/invitations/bob", asUser("alice"))).status, 404);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM space_member WHERE space_id=1 AND user_id=3").get().count, 0);

  const second = await inviteBob();
  assert.equal(second.status, 200);
  assert.equal((await second.json()).role, 1);
  sqlite.exec("UPDATE user SET row_status='ARCHIVED' WHERE id=3");

  const adminList = await request("/api/v1/spaces/invitation-life/invitations", asUser("alice"));
  assert.equal(adminList.status, 200);
  assert.deepEqual((await adminList.json()).spaceInvitations.map((item) => item.name), [firstBody.name]);
  const adminGet = await request("/api/v1/spaces/invitation-life/invitations/bob", asUser("alice"));
  assert.equal(adminGet.status, 200);
  assert.equal((await adminGet.json()).role, 1);

  const oldInviteeToken = await request("/api/v1/spaces/invitation-life/invitations/bob/accept", {
    method: "POST",
    ...asUser("bob", {}),
  });
  assert.equal(oldInviteeToken.status, 401);

  const reInviteArchived = await request("/api/v1/spaces/invitation-life/invitations", {
    method: "POST",
    ...asUser("alice", { invitee: "users/bob", role: 2 }),
  });
  assert.equal(reInviteArchived.status, 400);

  const revoke = await request("/api/v1/spaces/invitation-life/invitations/bob", {
    method: "DELETE",
    ...asUser("alice", {}),
  });
  assert.equal(revoke.status, 200);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM space_member WHERE space_id=1 AND user_id=3").get().count, 0);
  assert.equal((await request("/api/v1/spaces/invitation-life/invitations", asUser("alice")).then((response) => response.json())).spaceInvitations.length, 0);
});

test("Space member lookup and mutation never expose archived or dangling memberships", async () => {
  const created = await request("/api/v1/spaces", {
    method: "POST",
    ...asUser("alice", { spaceId: "member-state", space: { title: "Member state" } }),
  });
  assert.equal(created.status, 200);
  const invited = await request("/api/v1/spaces/member-state/invitations", {
    method: "POST",
    ...asUser("alice", { invitee: "users/bob", role: 2 }),
  });
  assert.equal(invited.status, 200);
  const accepted = await request("/api/v1/spaces/member-state/invitations/bob/accept", {
    method: "POST",
    ...asUser("bob", {}),
  });
  assert.equal(accepted.status, 200);

  sqlite.exec("UPDATE user SET row_status='ARCHIVED' WHERE id=3");
  const listed = await request("/api/v1/spaces/member-state/members", asUser("alice"));
  assert.equal(listed.status, 200);
  assert.deepEqual((await listed.json()).spaceMembers.map((member) => member.user), ["users/alice"]);
  assert.equal((await request("/api/v1/spaces/member-state/members/bob", asUser("alice"))).status, 404);

  const patch = await request("/api/v1/spaces/member-state/members/bob", {
    method: "PATCH",
    ...asUser("alice", { role: 1 }),
  });
  assert.equal(patch.status, 404);
  const remove = await request("/api/v1/spaces/member-state/members/bob", {
    method: "DELETE",
    ...asUser("alice", {}),
  });
  assert.equal(remove.status, 404);
});

test("Space deletion is administrator-only and removes scoped data and stored attachment objects", async () => {
  const created = await request("/api/v1/spaces", {
    method: "POST",
    ...asUser("alice", { spaceId: "delete-space", space: { title: "Delete me" } }),
  });
  assert.equal(created.status, 200);
  const space = await created.json();
  const spaceRow = sqlite.prepare("SELECT id FROM space WHERE uid = 'delete-space'").get();
  assert.ok(spaceRow);

  const invite = await request("/api/v1/spaces/delete-space/invitations", {
    method: "POST",
    ...asUser("alice", { invitee: "users/bob", role: 2 }),
  });
  assert.equal(invite.status, 200);
  const accept = await request("/api/v1/spaces/delete-space/invitations/bob/accept", {
    method: "POST",
    ...asUser("bob", {}),
  });
  assert.equal(accept.status, 200);

  sqlite.prepare("INSERT INTO memo (id, uid, creator_id, content, visibility, space_id) VALUES (?, ?, ?, ?, ?, ?)")
    .run(4, "delete-space-memo", 2, "delete with Space", "PRIVATE", spaceRow.id);
  sqlite.prepare("INSERT INTO memo (id, uid, creator_id, content, visibility) VALUES (?, ?, ?, ?, ?)")
    .run(5, "outside-space-memo", 2, "keep outside Space", "PUBLIC");
  addAttachment({ uid: "delete-space-attachment", memoId: 4, creatorId: 2, filename: "space-delete.txt" });
  addAttachment({ uid: "outside-space-attachment", memoId: 5, creatorId: 2, filename: "outside-space.txt" });
  sqlite.prepare("INSERT INTO reaction (creator_id, content_id, reaction_type) VALUES (?, ?, ?)")
    .run(2, "delete-space-memo", "LIKE");
  sqlite.prepare("INSERT INTO memo_share (uid, memo_id, creator_id) VALUES (?, ?, ?)")
    .run("delete-space-share", 4, 2);
  sqlite.prepare("INSERT INTO memo_relation (memo_id, related_memo_id, type) VALUES (?, ?, ?)")
    .run(4, 5, "REFERENCE");

  const memberDelete = await request("/api/v1/spaces/delete-space", {
    method: "DELETE",
    ...asUser("bob", {}),
  });
  assert.equal(memberDelete.status, 403);

  const globalAdminDelete = await request("/api/v1/spaces/delete-space", {
    method: "DELETE",
    ...asUser("admin", {}),
  });
  assert.equal(globalAdminDelete.status, 404);

  const deleted = await request("/api/v1/spaces/delete-space", {
    method: "DELETE",
    ...asUser("alice", {}),
  });
  assert.equal(deleted.status, 200);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM space WHERE uid = 'delete-space'").get().count, 0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM memo WHERE id = 4").get().count, 0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM attachment WHERE uid = 'delete-space-attachment'").get().count, 0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM reaction WHERE content_id = 'delete-space-memo'").get().count, 0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM memo_share WHERE uid = 'delete-space-share'").get().count, 0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM memo_relation WHERE memo_id = 4 OR related_memo_id = 4").get().count, 0);
  assert.equal(objects.has("delete-space-attachment"), false);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM memo WHERE id = 5 AND uid = 'outside-space-memo'").get().count, 1);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM attachment WHERE uid = 'outside-space-attachment'").get().count, 1);
  assert.equal(objects.has("outside-space-attachment"), true);
  assert.equal((await request("/api/v1/spaces/delete-space", asUser("alice"))).status, 404);
  assert.equal((await request("/api/v1/spaces", asUser("alice")).then((response) => response.json())).spaces.length, 0);
});

test("Space deletion is administrator-only and removes scoped data and stored attachment objects", async () => {
  const created = await request("/api/v1/spaces", {
    method: "POST",
    ...asUser("alice", { spaceId: "delete-space", space: { title: "Delete me" } }),
  });
  assert.equal(created.status, 200);
  const spaceRow = sqlite.prepare("SELECT id FROM space WHERE uid = 'delete-space'").get();
  assert.ok(spaceRow);

  const invite = await request("/api/v1/spaces/delete-space/invitations", {
    method: "POST",
    ...asUser("alice", { invitee: "users/bob", role: 2 }),
  });
  assert.equal(invite.status, 200);
  const accept = await request("/api/v1/spaces/delete-space/invitations/bob/accept", {
    method: "POST",
    ...asUser("bob", {}),
  });
  assert.equal(accept.status, 200);

  sqlite.prepare("INSERT INTO memo (id, uid, creator_id, content, visibility, space_id) VALUES (?, ?, ?, ?, ?, ?)")
    .run(4, "delete-space-memo", 2, "delete with Space", "PRIVATE", spaceRow.id);
  sqlite.prepare("INSERT INTO memo (id, uid, creator_id, content, visibility) VALUES (?, ?, ?, ?, ?)")
    .run(5, "outside-space-memo", 2, "keep outside Space", "PUBLIC");
  addAttachment({ uid: "delete-space-attachment", memoId: 4, creatorId: 2, filename: "space-delete.txt" });
  addAttachment({ uid: "outside-space-attachment", memoId: 5, creatorId: 2, filename: "outside-space.txt" });
  sqlite.prepare("INSERT INTO reaction (creator_id, content_id, reaction_type) VALUES (?, ?, ?)")
    .run(2, "delete-space-memo", "LIKE");
  sqlite.prepare("INSERT INTO memo_share (uid, memo_id, creator_id) VALUES (?, ?, ?)")
    .run("delete-space-share", 4, 2);
  sqlite.prepare("INSERT INTO memo_relation (memo_id, related_memo_id, type) VALUES (?, ?, ?)")
    .run(4, 5, "REFERENCE");

  const memberDelete = await request("/api/v1/spaces/delete-space", {
    method: "DELETE",
    ...asUser("bob", {}),
  });
  assert.equal(memberDelete.status, 403);

  const globalAdminDelete = await request("/api/v1/spaces/delete-space", {
    method: "DELETE",
    ...asUser("admin", {}),
  });
  assert.equal(globalAdminDelete.status, 404);

  const deleted = await request("/api/v1/spaces/delete-space", {
    method: "DELETE",
    ...asUser("alice", {}),
  });
  assert.equal(deleted.status, 200);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM space WHERE uid = 'delete-space'").get().count, 0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM memo WHERE id = 4").get().count, 0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM attachment WHERE uid = 'delete-space-attachment'").get().count, 0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM reaction WHERE content_id = 'delete-space-memo'").get().count, 0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM memo_share WHERE uid = 'delete-space-share'").get().count, 0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM memo_relation WHERE memo_id = 4 OR related_memo_id = 4").get().count, 0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM inbox WHERE json_extract(message, '$.spaceUid') = 'delete-space'").get().count, 0);
  assert.equal(objects.has("delete-space-attachment"), false);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM memo WHERE id = 5 AND uid = 'outside-space-memo'").get().count, 1);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM attachment WHERE uid = 'outside-space-attachment'").get().count, 1);
  assert.equal(objects.has("outside-space-attachment"), true);
  assert.equal((await request("/api/v1/spaces/delete-space", asUser("alice"))).status, 404);
  assert.equal((await request("/api/v1/spaces", asUser("alice")).then((response) => response.json())).spaces.length, 0);
});

test("Memo persistence uses the same Unicode 17 grammar as AI tag suggestions", async () => {
  const content = [
    "A note about #C++ #a&b #技术/自建 and #don't.",
    "Emoji tags: #👩‍💻 #🏳️‍🌈 #1️⃣.",
    "Inline code `#inline-code` and multiline ``code",
    "#multiline-code",
    "code``.",
    "~~~markdown",
    "#tilde-fenced",
    "~~~",
    "    #indented-code",
    "\t#tab-indented-code",
    "```markdown",
    "#backtick-fenced",
    "```",
  ].join("\n");
  const response = await request("/api/v1/memos", {
    method: "POST",
    ...asUser("alice", { content, visibility: "PRIVATE" }),
  });
  assert.equal(response.status, 200);
  const memo = await response.json();
  assert.deepEqual(memo.tags, ["C++", "a&b", "技术/自建", "don't", "👩‍💻", "🏳️‍🌈", "1️⃣"]);

  const uid = String(memo.name).split("/").pop();
  const saved = sqlite.prepare("SELECT payload FROM memo WHERE uid = ?").get(uid);
  assert.ok(saved);
  assert.deepEqual(JSON.parse(saved.payload).tags, memo.tags);
});

test("personal RSS keeps its stable URL and outputs only the latest public normal memos", async () => {
  sqlite.exec(`
    UPDATE memo SET created_ts=100, updated_ts=100 WHERE id=1;
    INSERT INTO memo (id, uid, creator_id, content, visibility, created_ts, updated_ts, pinned)
      VALUES
      (4, 'rss-old-pinned', 2, 'Pinned but older public memo', 'PUBLIC', 200, 200, 1),
      (5, 'rss-new-unpinned', 2, 'Newest public memo & <safe>', 'PUBLIC', 300, 300, 0);
  `);

  const response = await request("/u/alice/rss.xml");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("Content-Type"), /application\/xml/);
  assert.equal(response.headers.get("Cache-Control"), "public, max-age=600");
  const xml = await response.text();
  const titles = [...xml.matchAll(/<item>\s*<title>([\s\S]*?)<\/title>/g)].map((match) => match[1]);
  assert.equal(titles[0], "Newest public memo &amp; &lt;safe&gt;");
  assert.equal(titles[1], "Pinned but older public memo");
  assert.ok(!xml.includes("protected fixture"));
  assert.ok(!xml.includes("private fixture"));
});

test("Explore RSS keeps its stable URL, latest-first order, XML escaping and public-only scope", async () => {
  sqlite.exec(`
    UPDATE memo SET created_ts=100, updated_ts=100 WHERE id=1;
    INSERT INTO memo (id, uid, creator_id, content, visibility, created_ts, updated_ts, pinned)
      VALUES
      (4, 'explore-old-pinned', 2, 'Old pinned public memo', 'PUBLIC', 200, 200, 1),
      (5, 'explore-new-unpinned', 3, 'Newest explore & <safe>', 'PUBLIC', 300, 300, 0);
  `);

  const response = await request("/explore/rss.xml");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("Content-Type"), /application\/xml/);
  assert.equal(response.headers.get("Cache-Control"), "public, max-age=600");
  const xml = await response.text();
  const titles = [...xml.matchAll(/<item>\s*<title>([\s\S]*?)<\/title>/g)].map((match) => match[1]);
  assert.match(titles[0], /Newest explore &amp; &lt;safe&gt;/);
  assert.match(titles[1], /Old pinned public memo/);
  assert.ok(!xml.includes("protected fixture"));
  assert.ok(!xml.includes("private fixture"));
});


test("public Space RSS exposes only public, normal, non-comment memos for that Space", async () => {
  sqlite.exec(`
    INSERT INTO space (id, uid, title, description) VALUES (1, 'team', 'Private Team Name', 'Do not expose this description');
    INSERT INTO space_member (space_id, user_id, status, role)
      VALUES (1, 2, 'ACTIVE', 'USER'), (1, 3, 'ACTIVE', 'USER');
    INSERT INTO memo (id, uid, creator_id, content, visibility, created_ts, updated_ts, pinned, space_id, payload, row_status)
      VALUES
      (4, 'space-public-old', 2, 'Older pinned public memo', 'PUBLIC', 200, 200, 1, 1, '{}', 'NORMAL'),
      (5, 'space-public-new', 3, 'Newest public & <safe>', 'PUBLIC', 300, 300, 0, 1, '{}', 'NORMAL'),
      (6, 'space-protected', 2, 'Protected member memo', 'PROTECTED', 400, 400, 0, 1, '{}', 'NORMAL'),
      (7, 'space-audience', 3, 'Space-only member memo', 'SPACE', 500, 500, 0, 1, '{}', 'NORMAL'),
      (8, 'space-private-alice', 2, 'Alice private memo', 'PRIVATE', 600, 600, 0, 1, '{}', 'NORMAL'),
      (9, 'space-private-bob', 3, 'Bob private memo', 'PRIVATE', 700, 700, 0, 1, '{}', 'NORMAL'),
      (10, 'space-comment', 2, 'Public comment must be excluded', 'PUBLIC', 800, 800, 0, 1, '{"parent":"space-public-new"}', 'NORMAL'),
      (11, 'space-archived', 2, 'Archived public memo', 'PUBLIC', 900, 900, 0, 1, '{}', 'ARCHIVED'),
      (12, 'other-space-public', 2, 'Memo from another Space', 'PUBLIC', 1000, 1000, 0, NULL, '{}', 'NORMAL');
  `);

  const response = await request("/spaces/team/rss.xml");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "public, max-age=600");
  assert.equal(response.headers.get("Referrer-Policy"), "no-referrer");
  const xml = await response.text();
  assert.match(xml, /Newest public &amp; &lt;safe&gt;/);
  assert.ok(xml.includes("Older pinned public memo"));
  assert.ok(!xml.includes("Private Team Name"));
  assert.ok(!xml.includes("Protected member memo"));
  assert.ok(!xml.includes("Space-only member memo"));
  assert.ok(!xml.includes("Alice private memo"));
  assert.ok(!xml.includes("Bob private memo"));
  assert.ok(!xml.includes("Public comment must be excluded"));
  assert.ok(!xml.includes("Archived public memo"));
  assert.ok(!xml.includes("Memo from another Space"));
  assert.ok(xml.indexOf("Newest public") < xml.indexOf("Older pinned"));
  // Supplying an invalid private token must not silently downgrade to public RSS.
  assert.equal((await request("/spaces/team/rss.xml?token=invalid")).status, 404);
});

test("member Space RSS uses the token owner's current read permissions and can be revoked", async () => {
  sqlite.exec(`
    INSERT INTO space (id, uid, title) VALUES (1, 'team', 'Team');
    INSERT INTO space_member (space_id, user_id, status, role) VALUES (1, 2, 'ACTIVE', 'USER');
    INSERT INTO memo (id, uid, creator_id, content, visibility, created_ts, updated_ts, space_id, payload)
      VALUES
      (4, 'rss-public', 3, 'Public memo', 'PUBLIC', 100, 100, 1, '{}'),
      (5, 'rss-protected', 3, 'Protected memo', 'PROTECTED', 200, 200, 1, '{}'),
      (6, 'rss-space', 3, 'Space audience memo', 'SPACE', 300, 300, 1, '{}'),
      (7, 'rss-own-private', 2, 'Alice private memo', 'PRIVATE', 400, 400, 1, '{}'),
      (8, 'rss-other-private', 3, 'Bob private memo', 'PRIVATE', 500, 500, 1, '{}');
  `);

  const created = await request("/api/v1/spaces/team/rss-tokens", {
    method: "POST",
    ...asUser("alice", {}),
  });
  assert.equal(created.status, 201);
  const issued = await created.json();
  assert.match(issued.secret, /^srss_[a-f0-9]{64}$/);
  assert.match(issued.feedUrl, /\/spaces\/team\/rss\.xml\?token=srss_/);
  const saved = sqlite.prepare("SELECT token_hash FROM space_rss_token WHERE uid=?").get(issued.token);
  assert.match(saved.token_hash, /^[a-f0-9]{64}$/);
  assert.notEqual(saved.token_hash, issued.secret);

  const listed = await request("/api/v1/spaces/team/rss-tokens", asUser("alice"));
  const listedBody = await listed.json();
  assert.equal(listed.status, 200);
  assert.equal(listed.headers.get("Cache-Control"), "no-store");
  assert.equal(listedBody.tokens.length, 1);
  assert.equal(listedBody.tokens[0].uid, issued.token);
  assert.equal(JSON.stringify(listedBody).includes(issued.secret), false);

  const feed = await request(`/spaces/team/rss.xml?token=${issued.secret}`);
  assert.equal(feed.status, 200);
  assert.equal(feed.headers.get("Cache-Control"), "private, no-store, max-age=0");
  const xml = await feed.text();
  assert.ok(xml.includes("Public memo"));
  assert.ok(xml.includes("Protected memo"));
  assert.ok(xml.includes("Space audience memo"));
  assert.ok(xml.includes("Alice private memo"));
  assert.ok(!xml.includes("Bob private memo"));

  const revoked = await request(`/api/v1/spaces/team/rss-tokens/${issued.token}`, {
    method: "DELETE",
    ...asUser("alice", {}),
  });
  assert.equal(revoked.status, 200);
  assert.equal((await request(`/spaces/team/rss.xml?token=${issued.secret}`)).status, 404);
});

test("member Space RSS tokens stop working immediately when their owner leaves the Space", async () => {
  sqlite.exec(`
    INSERT INTO space (id, uid, title) VALUES (1, 'team', 'Team');
    INSERT INTO space_member (space_id, user_id, status, role) VALUES (1, 2, 'ACTIVE', 'USER');
    INSERT INTO memo (id, uid, creator_id, content, visibility, space_id)
      VALUES (4, 'rss-space-private', 2, 'Member-only memo', 'SPACE', 1);
  `);

  const created = await request("/api/v1/spaces/team/rss-tokens", {
    method: "POST",
    ...asUser("alice", {}),
  });
  const issued = await created.json();
  assert.equal(created.status, 201);
  assert.equal((await request(`/spaces/team/rss.xml?token=${issued.secret}`)).status, 200);

  const leave = await request("/api/v1/spaces/team/members/alice", {
    method: "DELETE",
    ...asUser("alice", {}),
  });
  assert.equal(leave.status, 200);
  assert.equal((await request(`/spaces/team/rss.xml?token=${issued.secret}`)).status, 404);
  assert.equal((await request("/api/v1/spaces/team/rss-tokens", asUser("alice"))).status, 404);

  // Rejoining the Space must not reactivate previously issued bearer URLs.
  sqlite.prepare("INSERT INTO space_member (space_id, user_id, status, role) VALUES (1, 2, 'ACTIVE', 'USER')").run();
  assert.equal((await request(`/spaces/team/rss.xml?token=${issued.secret}`)).status, 404);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM space_rss_token WHERE user_id=2").get().count, 0);
});

test("non-members cannot create or manage member Space RSS tokens", async () => {
  sqlite.exec("INSERT INTO space (id, uid, title) VALUES (1, 'team', 'Team');");
  const denied = await request("/api/v1/spaces/team/rss-tokens", {
    method: "POST",
    ...asUser("bob", {}),
  });
  assert.equal(denied.status, 404);
  assert.equal((await request("/api/v1/spaces/team/rss-tokens", asUser("bob"))).status, 404);
  assert.equal((await request("/api/v1/spaces/team/rss-tokens/fake-token", {
    method: "DELETE",
    ...asUser("bob", {}),
  })).status, 404);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM space_rss_token").get().count, 0);
});

test("each active Space member is limited to ten RSS tokens", async () => {
  sqlite.exec(`
    INSERT INTO space (id, uid, title) VALUES (1, 'team', 'Team');
    INSERT INTO space_member (space_id, user_id, status, role) VALUES (1, 2, 'ACTIVE', 'USER');
  `);

  for (let index = 0; index < 10; index += 1) {
    const response = await request("/api/v1/spaces/team/rss-tokens", {
      method: "POST",
      ...asUser("alice", {}),
    });
    assert.equal(response.status, 201);
  }
  const overflow = await request("/api/v1/spaces/team/rss-tokens", {
    method: "POST",
    ...asUser("alice", {}),
  });
  assert.equal(overflow.status, 429);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM space_rss_token WHERE space_id=1 AND user_id=2").get().count, 10);
});
