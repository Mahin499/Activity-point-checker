// Opt-in test against a local production server and the configured Appwrite project.
// Never print OTPs, cookies, passwords or linking codes.
import { Account, Client, Users, TablesDB, Query } from "node-appwrite";
import { chromium, type Page } from "playwright-core";
import { randomUUID, randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { endpoint, projectId, databaseId } from "../lib/config";
import { PointUpDB, rowKey } from "../lib/pointup-db";
import { hmacHex, signChallenge } from "../lib/auth-helpers";
import { execFileSync } from "node:child_process";
import { staffKey } from "../lib/sfa-store";
import { initial } from "../lib/model";
import type { Faculty } from "../lib/review";

const base = "http://localhost:3001";
const secret = () => randomBytes(20).toString("hex") + "!Db";
const email = () => "registration-" + randomUUID() + "@example.com";
async function run() {
  const key = process.env.APPWRITE_API_KEY;
  if (!key || process.env.REGISTRATION_LIVE !== "1")
    throw Error("Explicit opt-in required.");
  const client = new Client()
    .setEndpoint(endpoint)
    .setProject(projectId)
    .setKey(key);
  const users = new Users(client),
    account = new Account(client),
    tables = new TablesDB(client);
  const advisor = email(),
    operator = email(),
    student = email(),
    password = secret(),
    number = randomUUID();
  const college = "QA Institute " + randomUUID().slice(0, 6);
  const start = new Date(Date.now() - 60000).toISOString();
  const browser = await chromium.launch({ channel: "chrome" });
  const api = (page: Page, path: string, data?: unknown) =>
    page.request.fetch(base + "/api/" + path, {
      method: data ? "POST" : "GET",
      data,
      headers: { origin: base, "content-type": "application/json" },
    });
  async function lookup(address: string) {
    const result = await users.list({
      queries: [Query.equal("email", address), Query.limit(1)],
    });
    return result.users.find((user) => user.email === address);
  }
  async function login(page: Page, address: string, pw: string) {
    const res = await api(page, "auth/session", {
      action: "sign-in",
      email: address,
      password: pw,
    });
    assert.equal(res.status(), 200, "password sign-in status " + res.status());
  }
  async function verifyOtp(page: Page, id: string, address: string) {
    // Ask Appwrite for a fresh OTP on this generated address. Bind that real token
    // to the same signed challenge used by the route without reading any inbox.
    const token = await account.createEmailToken({
      userId: id,
      email: address,
    });
    assert.equal(token.userId, id);
    assert.ok(/^\d{6}$/.test(token.secret));
    await page.context().addCookies([
      {
        url: base,
        name: "pointup_challenge",
        value: signChallenge(key!, token.$id, address, false),
        httpOnly: true,
        sameSite: "Lax",
      },
    ]);
    await page.getByLabel("Digit 1").fill(token.secret);
    await page.getByRole("button", { name: "Verify OTP" }).click();
  }
  async function verified(address: string, name: string) {
    const password = secret();
    const user = await users.create({
      userId: randomUUID(),
      email: address,
      name,
    });
    const token = await account.createEmailToken({
      userId: user.$id,
      email: address,
    });
    const session = await account.createSession({
      tokenId: token.$id,
      secret: token.secret,
    });
    const verifiedAccount = new Account(
      new Client()
        .setProject(projectId)
        .setEndpoint(endpoint)
        .setSession(session.secret),
    );
    await verifiedAccount.updatePassword({ password });
    await verifiedAccount.updateName({ name });
    assert.ok((await users.get({ userId: user.$id })).emailVerification);
    return { ...user, password };
  }
  try {
    const page = await browser.newPage({
      viewport: { width: 375, height: 812 },
      isMobile: true,
      hasTouch: true,
    });
    await page.goto(base + "/login");
    await page.getByRole("link", { name: "Faculty (SFA)" }).click();
    await page.getByRole("button", { name: "Register", exact: true }).click();
    await page.getByLabel("Email address").fill(advisor);
    await page.getByRole("button", { name: "Send OTP" }).click();
    await page.getByLabel("Digit 1").waitFor();
    const applicant = await lookup(advisor);
    assert.ok(applicant && !applicant.emailVerification);
    const db = new PointUpDB(tables, applicant.$id);
    assert.equal(await db.role(), "applicant");
    assert.equal(await db.read("faculty", applicant.$id), null);
    assert.equal((await api(page, "faculty")).status(), 401);
    await verifyOtp(page, applicant.$id, advisor);
    await page.getByLabel("Full name").waitFor();
    assert.ok((await users.get({ userId: applicant.$id })).emailVerification);
    for (const path of ["state", "faculty", "faculty/admin", "sfa"])
      assert.equal((await api(page, path)).status(), 403);
    console.log(
      "PASS registration, Appwrite OTP validation and applicant isolation",
    );
    const fields = {
      "Full name": "Test Advisor",
      "College name": college,
      Department: "Computing",
      "Faculty identification number": number,
      Designation: "Assistant Professor",
      Password: password,
      "Confirm password": password,
    };
    for (const [label, value] of Object.entries(fields))
      await page.getByLabel(label, { exact: true }).fill(value);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1,
      ),
    );
    await page.getByRole("button", { name: "Submit for approval" }).click();
    await page
      .getByText("Awaiting administrator approval", { exact: true })
      .waitFor();
    assert.equal(
      (await api(page, "faculty/admin", { action: "approve" })).status(),
      403,
    );
    assert.equal((await api(page, "faculty")).status(), 403);
    assert.equal(await db.read("faculty", applicant.$id), null);
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.waitForURL("**/login");
    await login(page, advisor, password);
    await page.goto(base + "/");
    await page
      .getByText("Awaiting administrator approval", { exact: true })
      .waitFor();
    console.log(
      "PASS persistent pending status, password and self-approval denial",
    );
    const adminUser = await verified(operator, "Test Registration Officer");
    execFileSync(
      process.execPath,
      [
        "--import",
        "tsx",
        "scripts/faculty.ts",
        "authorize-admin",
        adminUser.$id,
      ],
      { stdio: "pipe" },
    );
    const adminPage = await browser.newPage();
    await login(adminPage, operator, adminUser.password);
    await adminPage.goto(base + "/faculty");
    const card = adminPage.getByRole("article").filter({ hasText: number });
    const approve = card.getByRole("button", { name: "Approve faculty" });
    await approve.waitFor();
    assert.ok(await approve.isDisabled());
    await card.getByRole("checkbox").check();
    await approve.click();
    await adminPage
      .getByText("Test Advisor · Approved", { exact: true })
      .waitFor();
    await page.bringToFront();
    await page
      .getByRole("button", { name: "Copy Code" })
      .waitFor({ timeout: 45000 });
    const f = await db.read<Faculty>("faculty", applicant.$id);
    assert.ok(f && /^SFA-[A-F0-9]{16}$/.test(f.code));
    assert.ok((await page.locator(".sfa-code").innerText()).includes(f.code));
    assert.equal(await db.role(), "faculty");
    assert.equal((await api(page, "faculty/admin")).status(), 403);
    await page.getByLabel("Faculty profile").click();
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.waitForURL("**/login");
    await page.goto(base + "/login?faculty=1");
    await page.getByLabel("Email address").fill(advisor);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign In", exact: true }).click();
    await page.getByRole("button", { name: "Copy Code" }).waitFor();
    assert.ok((await page.locator(".sfa-code").innerText()).includes(f.code));
    console.log(
      "PASS administrator review, activation, automatic code and faculty login",
    );
    const learner = { name: "Test Learner", password: secret() };
    const studentPage = await browser.newPage({
      viewport: { width: 390, height: 844 },
    });
    await studentPage.goto(base + "/login");
    await studentPage
      .getByRole("button", { name: "Register", exact: true })
      .click();
    await studentPage.getByLabel("Full name").fill(learner.name);
    await studentPage.getByLabel("Email address").fill(student);
    await studentPage
      .getByLabel("Password", { exact: true })
      .fill(learner.password);
    await studentPage.getByRole("button", { name: "Send OTP" }).click();
    await studentPage.getByLabel("Digit 1").waitFor();
    const studentUser = await lookup(student);
    assert.ok(studentUser);
    await verifyOtp(studentPage, studentUser.$id, student);
    await studentPage.getByLabel("Student name", { exact: true }).waitFor();
    await api(studentPage, "auth/session", { action: "sign-out" });
    await login(studentPage, student, learner.password);
    console.log(
      "PASS student registration, OTP verification and password login",
    );
    const profile = {
      ...initial,
      name: learner.name,
      college,
      branch: "CS",
      register: "QA123",
      admission: "2024-07-01",
      graduation: "2028-06-30",
    };
    assert.equal(
      (
        await api(studentPage, "state", {
          revision: 0,
          cmd: { action: "profile", profile },
        })
      ).status(),
      200,
    );
    assert.equal(
      (
        await api(studentPage, "auth/session", {
          action: "register-faculty",
          email: operator,
        })
      ).status(),
      409,
    );
    assert.equal(
      (await api(studentPage, "faculty/application", {})).status(),
      403,
    );
    assert.equal((await api(studentPage, "faculty/admin")).status(), 403);
    await studentPage.goto(base + "/");
    await studentPage
      .getByRole("button", { name: "Profile", exact: true })
      .click();
    await studentPage.getByPlaceholder("SFA-…").fill(f.code);
    await studentPage.getByRole("button", { name: "Verify code" }).click();
    await studentPage.getByText(/Assistant Professor · Computing/).waitFor();
    await studentPage
      .getByRole("button", { name: "Confirm connection" })
      .click();
    await studentPage.getByText("Connected", { exact: true }).waitFor();
    await page.bringToFront();
    await page
      .getByText("Test Learner", { exact: true })
      .waitFor({ timeout: 50000 });
    console.log(
      "PASS duplicate email denial, protected APIs, mobile student linking and faculty roster refresh",
    );
  } finally {
    await browser.close();
    const ids: string[] = [];
    const rows: { tableId: string; rowId: string }[] = [];
    const track = (tableId: string, rowId: string) =>
      rows.push({ tableId, rowId });
    for (const address of [advisor, student, operator]) {
      const user = await lookup(address);
      for (const scope of ["password:", "verify:", "send:"])
        track("limits", rowKey("quota", hmacHex(key, scope + address)));
      if (!user) continue;
      const id = user.$id;
      ids.push(id);
      const faculty = await new PointUpDB(tables, id).read<Faculty>(
        "faculty",
        id,
      );
      if (faculty) track("sfa_codes", rowKey(faculty.code));
      for (const t of [
        "faculty_applications",
        "students",
        "roles",
        "ledger",
        "rosters",
        "sfa_inbox",
        "verifications",
        "faculty",
        "assignments",
      ])
        track(t, id);
      for (const scope of ["apply:", "sfa:"])
        track("limits", rowKey("quota", scope + id));
    }
    track("faculty_ids", staffKey({ college, number }));
    const audit = await tables.listRows({
      databaseId,
      tableId: "sfa_audit",
      queries: [Query.greaterThanEqual("$createdAt", start), Query.limit(100)],
    });
    for (const row of audit.rows) {
      const info = JSON.parse(row.payload);
      if (
        ids.includes(info.actor) ||
        ids.includes(info.facultyId) ||
        ids.includes(info.studentId)
      )
        track("sfa_audit", row.$id);
    }
    let failures = 0;
    for (let i = 0; i < rows.length; i += 6)
      await Promise.all(
        rows.slice(i, i + 6).map((row) =>
          tables.deleteRow({ databaseId, ...row }).catch((e) => {
            if (e.code !== 404) failures++;
          }),
        ),
      );
    for (const userId of ids)
      await users.delete({ userId }).catch(() => failures++);
    if (failures) throw Error("Cleanup failure");
    console.log("Temporary Appwrite users and records removed", ids.length);
  }
}
run().catch((e) => {
  console.error(
    e.type || e.name,
    e.code || "",
    e.message
      .split("\n")[0]
      .replace(/SFA-[\w-]+/gi, "[private]")
      .slice(0, 140),
    e.stack
      ?.split("\n")
      .find((line: string) => line.includes("registration-live.ts")),
  );
  process.exitCode = 1;
});
