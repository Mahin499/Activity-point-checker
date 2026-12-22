// Opt-in integration test. Uses the original poster and a temporary verified
// Appwrite account. Does not submit the organiser's form or delete listings.
import assert from "node:assert/strict";
import { randomBytes, randomUUID, createHmac } from "node:crypto";
import { Account, Client, TablesDB, Users } from "node-appwrite";
import { chromium } from "playwright-core";
import { databaseId, endpoint, projectId } from "../lib/config";
import { sessionDigest } from "../lib/inactivity";
import { initial } from "../lib/model";

const site = process.env.NEXT_PUBLIC_SITE_URL;
const key = process.env.APPWRITE_API_KEY;
const poster = process.env.EVENT_TEST_POSTER;
if (!poster || !key || !site)
  throw Error(
    "Set EVENT_TEST_POSTER and configure Appwrite and the target site.",
  );
const client = new Client()
  .setEndpoint(endpoint)
  .setProject(projectId)
  .setKey(key);
const users = new Users(client),
  account = new Account(client),
  tables = new TablesDB(client);
const browser = await chromium.launch({ channel: "chrome", headless: true });
let uid = "",
  idleId = "";
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  page.setDefaultTimeout(45000);
  await page.goto(site + "/login");
  await page.getByRole("link", { name: /Check Event Points/i }).click();
  await page
    .locator('input[aria-label="Upload event poster or PDF"]')
    .setInputFiles(poster);
  async function submit() {
    const [res] = await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().endsWith("/api/event-checker") &&
          r.request().method() === "POST",
      ),
      page.getByRole("button", { name: "Analyze with AI" }).click(),
    ]);
    assert.equal(res.status(), 200);
    return res.json();
  }
  const body = await submit();
  assert.match(body.eventName, /front.end development in the age of AI/i);
  assert.equal(body.ruleCode, "2.3");
  assert.equal(body.potentialParticipationPoints, 2);
  assert.equal(body.status, "AMBER");
  assert.equal(body.publishedToExplore, true);
  assert.equal(body.registrationDeadline, "");
  assert.equal(body.expiresAt, "2026-12-28T18:30:00.000Z");
  assert.equal(body.qrUrl, "https://share.google/pml657hJt476FT6n4");
  assert.equal(body.registrationLink, "https://forms.gle/FMjKei4NKxx2JvV29");
  const register = page.getByRole("link", { name: /Register Now/ });
  await register.waitFor();
  assert.equal(await register.getAttribute("href"), body.registrationLink);
  await page
    .getByText(/Estimated points · Eligibility not confirmed/)
    .waitFor();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  );
  const again = await submit();
  assert.equal(again.cached, true);
  assert.equal(again.publishedEventId, body.publishedEventId);
  console.log(
    "PASS poster, decoded URL, registration, estimate, mobile layout and cache",
  );

  const email = "pointup-events-" + randomUUID() + "@example.com";
  const password = randomBytes(24).toString("hex") + "B#";
  const user = await users.create({
    userId: randomUUID(),
    name: "Event regression",
    email,
  });
  uid = user.$id;
  const token = await account.createEmailToken({ userId: uid, email });
  const verified = await account.createSession({
    tokenId: token.$id,
    secret: token.secret,
  });
  const newStudent = new Account(
    new Client()
      .setEndpoint(endpoint)
      .setProject(projectId)
      .setSession(verified.secret),
  );
  await newStudent.updatePassword({ password });
  await newStudent.updateName({ name: user.name });
  assert.ok((await users.get({ userId: uid })).emailVerification);
  const login = await page.request.post(site + "/api/auth/session", {
    headers: { origin: site },
    data: { action: "sign-in", email, password },
  });
  assert.equal(login.status(), 200, "Appwrite student sign-in");
  const session = (await page.context().cookies(site)).find(
    (c) => c.name === "pointup_appwrite",
  );
  assert.ok(session);
  idleId = createHmac("sha256", "pointup-idle-row")
    .update(sessionDigest(key, session.value))
    .digest("hex")
    .slice(0, 36);
  const profile = {
    ...initial,
    name: user.name,
    register: "QA123",
    college: "Event regression",
    branch: "ECE",
    semester: 4,
    admission: "2024-07-01",
    graduation: "2028-06-30",
  };
  const saved = await page.request.post(site + "/api/state", {
    headers: { origin: site },
    data: { revision: 0, cmd: { action: "profile", profile } },
  });
  assert.equal(saved.status(), 200, "Save student profile");
  await page.goto(site);
  const explore = () =>
    page
      .locator("nav")
      .getByRole("button", { name: "Explore", exact: true })
      .click();
  await explore();
  const card = page
    .locator("article")
    .filter({ hasText: /Front.End Development in the Age of AI/i });
  await card.waitFor();
  await page.getByRole("button", { name: "All Events", exact: true }).click();
  await card.waitFor();
  assert.equal(await card.count(), 1);
  assert.match(await card.innerText(), /Steve Jobs Hall, MITS Kochi/);
  assert.equal(
    await card.getByRole("link", { name: /Register Now/ }).getAttribute("href"),
    body.registrationLink,
  );
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  );
  await card.getByRole("button", { name: "Event details" }).click();
  assert.equal(await register.getAttribute("target"), "_blank");
  const [popup] = await Promise.all([
    page.waitForEvent("popup"),
    register.click(),
  ]);
  await popup.waitForURL(/^https:\/\/(?:docs|accounts)\.google\.com\//, {
    waitUntil: "commit",
  });
  await popup.close();
  const [bookmark] = await Promise.all([
    page.waitForResponse(
      (r) => r.url().endsWith("/api/state") && r.request().method() === "POST",
    ),
    card.getByRole("button", { name: "Bookmark" }).click(),
  ]);
  assert.equal(bookmark.status(), 200);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.reload();
  await explore();
  await page.getByRole("button", { name: "My plan", exact: true }).click();
  await card.getByRole("button", { name: "Unsave" }).waitFor();
  console.log(
    "PASS signed-in recommendations, All Events, details, registration tab and persisted bookmark",
  );
} finally {
  await browser.close();
  if (uid) {
    try {
      for (const [tableId, rowId] of [
        ["students", uid],
        ["ledger", uid],
        ["limits", idleId],
      ]) {
        if (rowId)
          await tables
            .deleteRow({ databaseId, tableId, rowId })
            .catch((err) => {
              if (err.code !== 404) throw err;
            });
      }
    } finally {
      await users.delete({ userId: uid });
    }
    console.log("Removed temporary Appwrite student");
  }
}
