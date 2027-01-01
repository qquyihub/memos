import type { UserPayload } from "../types";
import * as spaceDB from "../db/space";

export interface MemoAccessSubject {
  visibility: string;
  creator_id: number;
  space_id?: number | null;
  row_status?: string;
}

export type MemoAccessDeniedStatus = 401 | 403 | 404;

/**
 * Decide whether a caller may read one memo.
 * Instance administrators are point-read superusers, but collection queries
 * deliberately do not call this with allowInstanceAdmin=true. SPACE audience
 * always requires active membership; authorship alone is not a membership.
 */
export function getMemoReadDeniedStatus(
  memo: MemoAccessSubject,
  user: UserPayload | undefined,
  memberSpaceIds: Set<number> = new Set(),
  allowInstanceAdmin = true,
): MemoAccessDeniedStatus | undefined {
  if (memo.visibility === "SPACE" && !memo.space_id) return 404;
  if (memo.row_status === "ARCHIVED" && (!user || (user.id !== memo.creator_id && user.role !== "ADMIN"))) return 404;
  if (allowInstanceAdmin && user?.role === "ADMIN") return undefined;

  if (memo.visibility === "PUBLIC") return undefined;
  if (memo.visibility === "PROTECTED") return user ? undefined : 401;
  if (memo.visibility === "SPACE") {
    if (!user) return 401;
    return memo.space_id && memberSpaceIds.has(memo.space_id) ? undefined : 403;
  }
  if (memo.visibility === "PRIVATE") {
    return user && user.id === memo.creator_id ? undefined : user ? 403 : 401;
  }
  return 404;
}

/** Resolve the placement and membership required for a named memo read. */
export async function getMemoReadDeniedStatusForRequest(
  db: D1Database,
  memo: MemoAccessSubject,
  user: UserPayload | undefined,
): Promise<MemoAccessDeniedStatus | undefined> {
  if (memo.visibility === "SPACE") {
    if (!memo.space_id) return 404;
    const space = await spaceDB.getSpaceById(db, memo.space_id);
    if (!space) return 404;
  }

  const memberSpaceIds =
    user && memo.visibility === "SPACE" && memo.space_id
      ? await spaceDB.getActiveSpaceIdsForUser(db, user.id)
      : new Set<number>();
  return getMemoReadDeniedStatus(memo, user, memberSpaceIds);
}

/**
 * Collection reads do not inherit the instance-admin named-resource bypass
 * and do not include archived rows.
 */
export function getMemoCollectionReadDeniedStatus(
  memo: MemoAccessSubject,
  user: UserPayload | undefined,
  memberSpaceIds: Set<number> = new Set(),
): MemoAccessDeniedStatus | undefined {
  if (memo.row_status === "ARCHIVED") return 404;
  return getMemoReadDeniedStatus(memo, user, memberSpaceIds, false);
}

/**
 * Reading an assigned PUBLIC/PROTECTED memo does not grant participation.
 * Comments, reactions and management of assigned child resources require
 * active membership. Instance administrators are exempt, but dangling Space
 * placements remain invalid.
 */
export async function getMemoParticipationDeniedStatus(
  db: D1Database,
  memo: MemoAccessSubject,
  user: UserPayload | undefined,
): Promise<MemoAccessDeniedStatus | undefined> {
  if (!user) return 401;
  if (memo.space_id === undefined || memo.space_id === null) return undefined;

  const space = await spaceDB.getSpaceById(db, memo.space_id);
  if (!space) return 404;
  if (user.role === "ADMIN") return undefined;

  return (await spaceDB.isActiveSpaceMember(db, memo.space_id, user.id)) ? undefined : 403;
}
