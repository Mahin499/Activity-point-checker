import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { Client, Users } from "node-appwrite";
import { chromium } from "playwright-core";
import { endpoint, projectId } from "../lib/config";

const site = process.env.TEST_SITE || "http://localhost:3001";
const key = process.env.APPWRITE_API_KEY;
if (!key) {
  console.log("Skipping live inactivity browser test: APPWRITE_API_KEY not set");
  process.exit(0);
}

const client = new Client().setEndpoint(endpoint).setProject(projectId).setKey(key);
const users = new Users(client);
const uid = randomUUID();
const email = `idle-test-${Date.now()}@example.com`;
const password = `PtUp!${randomBytes(8).toString("hex")}`;

await users.create({ userId: uid, email, password, name: "Idle Test Student" });
await users.updateEmailVerification({ userId: uid, emailVerification: true });

const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
  await ctx.clock.install();
  const tab1 = await ctx.newPage();
  await tab1.goto(`${site}/login`, { waitUntil: "load" });

  // Sign in via real /api/auth/session endpoint in browser context
  const signInRes = await tab1.evaluate(
    async ({ email, password }) => {
      const r = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sign-in", email, password }),
      });
      return { ok: r.ok, status: r.status, body: await r.text() };
    },
    { email, password },
  );
  assert.equal(signInRes.ok, true, `Test user sign-in failed (${signInRes.status}): ${signInRes.body}`);

  await tab1.goto(`${site}/`, { waitUntil: "load" });
  await tab1.getByText(/Welcome|Onboarding|Profile|Activity points/i).first().waitFor();

  // Open Tab 2 to test multi-tab synchronization
  const tab2 = await ctx.newPage();
  await tab2.goto(`${site}/`, { waitUntil: "load" });
  await tab2.getByText(/Welcome|Onboarding|Set up your profile|Activity points/i).first().waitFor();

  // Advance 8m30s -> no warning modal yet
  await ctx.clock.fastForward(8 * 60 * 1000 + 30 * 1000);
  await tab1.waitForTimeout(200);
  assert.equal(await tab1.getByText("Are you still there?").count(), 0);

  // Genuine interaction resets timer; advancing another 5m (13m30s total, 5m idle) stays active
  await tab1.mouse.click(200, 200);
  await ctx.clock.fastForward(5 * 60 * 1000);
  await tab1.waitForTimeout(200);
  assert.equal(await tab1.getByText("Are you still there?").count(), 0);

  // Advance 4m10s more -> 9m10s idle -> "Are you still there?" warning modal appears
  await ctx.clock.fastForward(4 * 60 * 1000 + 10 * 1000);
  await tab1.getByText("Are you still there?").waitFor();
  await tab1
    .getByText("For your security, you will be automatically signed out in 60 seconds due to inactivity.")
    .waitFor();

  // Click Stay Signed In -> validates server session and resets timer
  await tab1.getByRole("button", { name: "Stay Signed In" }).click();
  await tab1.waitForFunction(() => !document.querySelector('[aria-labelledby="idle-warning-title"]'));

  // Advance full 10m05s (simulate sleep/inactivity) -> Tab 1 & Tab 2 automatically sign out
  await ctx.clock.fastForward(10 * 60 * 1000 + 5000);
  await tab1.waitForURL(/\/login\?reason=timeout/, { timeout: 15000, waitUntil: "domcontentloaded" });
  await tab1
    .getByText("You have been signed out due to 10 minutes of inactivity. Please sign in again to continue.")
    .waitFor();

  // Protected API must reject expired session after timeout
  const stateStatus = await tab1.evaluate(async () => (await fetch("/api/state")).status);
  assert.equal(stateStatus, 401, "Protected /api/state must return 401 after timeout");
  const refreshStatus = await tab1.evaluate(
    async () =>
      (
        await fetch("/api/auth/refresh", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        })
      ).status,
  );
  assert.equal(refreshStatus, 401, "/api/auth/refresh must return 401 after timeout");

  // Reloading / must stay locked out (cannot revive expired session)
  await tab1.goto(`${site}/`, { waitUntil: "load" });
  await tab1.waitForURL(/\/login/, { timeout: 10000 });
  assert.match(tab1.url(), /\/login/);

  // Multi-tab logout check
  await tab2.waitForURL(/\/login/, { timeout: 10000, waitUntil: "domcontentloaded" });

  console.log("Live 10-min inactivity timeout, warning modal, multi-tab sync, sleep/wake, and 401 lockout passed!");
} finally {
  await browser.close();
  await users.delete({ userId: uid }).catch(() => {});
}
