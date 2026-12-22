import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  IDLE_TIMEOUT_MS,
  IDLE_WARNING_MS,
  evaluateIdleState,
  sessionDigest,
  signActivityToken,
  verifyActivityToken,
} from "../lib/inactivity";

const root = process.cwd();

test("inactivity timeout constants are strictly 9 minutes warning and 10 minutes expiration", () => {
  assert.equal(IDLE_WARNING_MS, 9 * 60 * 1000);
  assert.equal(IDLE_TIMEOUT_MS, 10 * 60 * 1000);
});

test("HMAC activity token signs, verifies, and rejects tampering or user swaps", () => {
  const key = "test-server-signing-key";
  const secret = "appwrite-session-secret-123";
  const sid = sessionDigest(key, secret);
  const now = 1_780_000_000_000;
  const token = signActivityToken(key, sid, "user_1", now);

  assert.deepEqual(verifyActivityToken(key, token, sid, "user_1"), {
    uid: "user_1",
    lastActiveAt: now,
  });
  assert.equal(verifyActivityToken(key, token, sid, "user_2"), null);
  assert.equal(
    verifyActivityToken(key, token, sessionDigest(key, "other-secret"), "user_1"),
    null,
  );
  const tampered = token.replace(String(now), String(now + 60_000));
  assert.equal(verifyActivityToken(key, tampered, sid, "user_1"), null);
});

test("evaluateIdleState enforces 10-minute server timeout, cookie stripping, and revoked sessions", async () => {
  const key = "test-server-signing-key";
  const secret = "appwrite-session-secret-456";
  const sid = sessionDigest(key, secret);
  const uid = "user_42";
  const t0 = 1_780_000_000_000;
  const token = signActivityToken(key, sid, uid, t0);

  // Active at 9m59s
  const activeRes = await evaluateIdleState({
    key,
    tables: null,
    secret,
    uid,
    cookieToken: token,
    now: t0 + IDLE_TIMEOUT_MS - 1,
  });
  assert.deepEqual(activeRes, { active: true, lastActiveAt: t0 });

  // Expired at exact 10m00s
  const expiredRes = await evaluateIdleState({
    key,
    tables: null,
    secret,
    uid,
    cookieToken: token,
    now: t0 + IDLE_TIMEOUT_MS,
  });
  assert.deepEqual(expiredRes, { active: false, reason: "expired" });

  // Cookie stripped -> falls back to sessionCreatedAtMs and still fails closed at 10m
  const strippedRes = await evaluateIdleState({
    key,
    tables: null,
    secret,
    uid,
    cookieToken: undefined,
    sessionCreatedAtMs: t0,
    now: t0 + IDLE_TIMEOUT_MS,
  });
  assert.deepEqual(strippedRes, { active: false, reason: "expired" });
});

test("background endpoints never reset idle timeout and caches stay disabled", () => {
  const serverSrc = readFileSync(path.join(root, "lib", "server.ts"), "utf8");
  assert.match(serverSrc, /options\?: \{ activity\?: boolean \}/);
  assert.match(serverSrc, /if \(options\?\.activity\)/);

  const refreshSrc = readFileSync(
    path.join(root, "app", "api", "auth", "refresh", "route.ts"),
    "utf8",
  );
  // auth/refresh validates session without { activity: true }
  assert.doesNotMatch(refreshSrc, /activity:\s*true/);

  const stateSrc = readFileSync(
    path.join(root, "app", "api", "state", "route.ts"),
    "utf8",
  );
  // GET /api/state validates session without { activity: true }, while POST sets { activity: true }
  const getPart = stateSrc.split("export async function POST")[0];
  assert.doesNotMatch(getPart, /activity:\s*true/);
  assert.match(stateSrc, /session\(req,\s*"student",\s*\{\s*activity:\s*true\s*\}\)/);

  const proxySrc = readFileSync(path.join(root, "proxy.ts"), "utf8");
  assert.match(proxySrc, /private, no-store, no-cache, must-revalidate, max-age=0/);

  const swSrc = readFileSync(path.join(root, "public", "sw.js"), "utf8");
  assert.match(swSrc, /CLEAR_AUTH_CACHES/);
  assert.match(swSrc, /cache:\s*"no-store"/);
});

test("IdleTimeoutGuard covers genuine gestures, 9m modal text, cross-tab sync, and wake detection", () => {
  const guardSrc = readFileSync(
    path.join(root, "components", "IdleTimeoutGuard.tsx"),
    "utf8",
  );
  for (const text of [
    "Are you still there?",
    "For your security, you will be automatically signed out in 60 seconds",
    "due to inactivity.",
    "Stay Signed In",
    "Sign Out Now",
    "BroadcastChannel",
    "visibilitychange",
    "pageshow",
    "timeout-sign-out",
    "stay-signed-in",
  ]) {
    assert.ok(guardSrc.includes(text), `Missing IdleTimeoutGuard feature: ${text}`);
  }
  for (const target of [
    "components/Tracker.tsx",
    "components/Faculty.tsx",
    "components/FacultyRegistration.tsx",
  ]) {
    const src = readFileSync(path.join(root, target), "utf8");
    assert.match(src, /<IdleTimeoutGuard/);
  }
});
