import { createHmac, timingSafeEqual } from "node:crypto";
import { type TablesDB } from "node-appwrite";
import { databaseId } from "./config";
import { hmacHex } from "./auth-helpers";

export const IDLE_TIMEOUT_MS = 10 * 60 * 1000;
export const IDLE_WARNING_MS = 9 * 60 * 1000;
export const ACTIVITY_COOKIE = "pointup_activity";

export type IdleRecord = {
  uid: string;
  lastActiveAt: number;
  revoked?: boolean;
};

function rowIdForSession(sid: string) {
  return createHmac("sha256", "pointup-idle-row")
    .update(sid)
    .digest("hex")
    .slice(0, 36);
}

export function sessionDigest(key: string, secret: string) {
  return hmacHex(key, `sid:${secret}`);
}

export function signActivityToken(
  key: string,
  sid: string,
  uid: string,
  lastActiveAt: number,
) {
  const payload = `${uid}.${lastActiveAt}`;
  const sig = hmacHex(key, `${sid}|${payload}`);
  return `${payload}.${sig}`;
}

export function verifyActivityToken(
  key: string,
  token: string | undefined,
  sid: string,
  uid: string,
): { uid: string; lastActiveAt: number } | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [tokUid, tsRaw, sig] = parts;
  if (tokUid !== uid || !/^\d{10,16}$/.test(tsRaw) || !/^[a-f0-9]{64}$/.test(sig)) {
    return null;
  }
  const lastActiveAt = Number(tsRaw);
  if (!Number.isFinite(lastActiveAt) || lastActiveAt <= 0) return null;
  const expected = hmacHex(key, `${sid}|${tokUid}.${tsRaw}`);
  const a = Buffer.from(sig, "hex");
  const b = Buffer.from(expected, "hex");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return { uid: tokUid, lastActiveAt };
}

export async function readIdleRecord(
  tables: TablesDB,
  sid: string,
): Promise<IdleRecord | null> {
  try {
    const row = await tables.getRow({
      databaseId,
      tableId: "limits",
      rowId: rowIdForSession(sid),
    });
    return JSON.parse(row.payload) as IdleRecord;
  } catch (error) {
    const type = (error as { type?: string }).type;
    if (type === "row_not_found" || type === "document_not_found") return null;
    return null;
  }
}

export async function writeIdleRecord(
  tables: TablesDB,
  sid: string,
  record: IdleRecord,
): Promise<void> {
  await tables
    .upsertRow({
      databaseId,
      tableId: "limits",
      rowId: rowIdForSession(sid),
      data: { payload: JSON.stringify(record) },
      permissions: [],
    })
    .catch(() => {});
}

export async function evaluateIdleState(options: {
  key: string;
  tables: TablesDB | null;
  secret: string;
  uid: string;
  cookieToken: string | undefined;
  sessionCreatedAtMs?: number;
  now?: number;
}): Promise<{ active: true; lastActiveAt: number } | { active: false; reason: "revoked" | "expired" }> {
  const now = options.now ?? Date.now();
  const sid = sessionDigest(options.key, options.secret);
  const parsedCookie = verifyActivityToken(
    options.key,
    options.cookieToken,
    sid,
    options.uid,
  );
  const dbRecord = options.tables
    ? await readIdleRecord(options.tables, sid)
    : null;

  if (dbRecord?.revoked) {
    return { active: false, reason: "revoked" };
  }

  // Use the authoritative timestamp: if both DB and cookie exist, take the newer valid touch
  // UNLESS the cookie itself is expired while DB wasn't updated (or DB is expired/revoked).
  let effectiveLastActive: number | null = null;
  if (parsedCookie && dbRecord && dbRecord.uid === options.uid) {
    effectiveLastActive = Math.max(parsedCookie.lastActiveAt, dbRecord.lastActiveAt);
  } else if (dbRecord && dbRecord.uid === options.uid) {
    effectiveLastActive = dbRecord.lastActiveAt;
  } else if (parsedCookie) {
    effectiveLastActive = parsedCookie.lastActiveAt;
  } else if (
    typeof options.sessionCreatedAtMs === "number" &&
    Number.isFinite(options.sessionCreatedAtMs)
  ) {
    effectiveLastActive = options.sessionCreatedAtMs;
  }

  if (effectiveLastActive === null) {
    return { active: false, reason: "expired" };
  }

  if (now - effectiveLastActive >= IDLE_TIMEOUT_MS) {
    return { active: false, reason: "expired" };
  }

  return { active: true, lastActiveAt: effectiveLastActive };
}
