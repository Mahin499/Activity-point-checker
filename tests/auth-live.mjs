import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { Client, TablesDB, Users } from "node-appwrite";
import { chromium } from "playwright-core";
import { databaseId, endpoint, projectId } from "../lib/config";

const site = process.env.TEST_SITE || "http://localhost:3001";
const key = process.env.APPWRITE_API_KEY;
if (!key) {
  console.log("Skipping live auth suite: APPWRITE_API_KEY missing");
  process.exit(0);
}

const client = new Client().setEndpoint(endpoint).setProject(projectId).setKey(key);
const users = new Users(client);
const tables = new TablesDB(client);

const studentId = randomUUID();
const studentEmail = `auth-student-${Date.now()}@example.com`;
const studentPassword = `Stu!${randomBytes(8).toString("hex")}`;

const facultyId = randomUUID();
const facultyEmail = `auth-faculty-${Date.now()}@example.com`;
const facultyPassword = `Fac!${randomBytes(8).toString("hex")}`;

await users.create({
  userId: studentId,
  email: studentEmail,
  password: studentPassword,
  name: "Auth Test Student",
});
await users.updateEmailVerification({ userId: studentId, emailVerification: true });

await users.create({
  userId: facultyId,
  email: facultyEmail,
  password: facultyPassword,
  name: "Auth Test Faculty",
});
await users.updateEmailVerification({ userId: facultyId, emailVerification: true });
await tables.createRow({
  databaseId,
  tableId: "roles",
  rowId: facultyId,
  data: { payload: JSON.stringify({ role: "faculty", email: facultyEmail }) },
  permissions: [],
});
await tables.createRow({
  databaseId,
  tableId: "faculty",
  rowId: facultyId,
  data: {
    payload: JSON.stringify({
      name: "Auth Test Faculty",
      email: facultyEmail,
      college: "Test Engineering College",
      department: "CSE",
      designation: "Assistant Professor",
      number: `FAC-${Date.now()}`,
      code: `SFA-AUTH${Math.floor(100 + Math.random() * 900)}`,
    }),
  },
  permissions: [],
});

const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  // 1. Incorrect password -> denied, exact message, no session
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(`${site}/login`, { waitUntil: "load" });
  await page.getByLabel("Email address").fill(studentEmail);
  await page.getByLabel("Password", { exact: true }).fill("WrongPassword#123");
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await page.getByText("Incorrect email or password. Please try again.").waitFor();
  assert.equal((await page.evaluate(async () => (await fetch("/api/state")).status)), 401);

  // 2. Unregistered email -> denied, exact message, no session
  await page.getByLabel("Email address").fill(`unregistered-${Date.now()}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill("SomePassword#123");
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await page.getByText("Incorrect email or password. Please try again.").waitFor();
  assert.equal((await page.evaluate(async () => (await fetch("/api/state")).status)), 401);

  // 3. Unauthorized student attempting Faculty login -> denied (403), no faculty session
  await page.goto(`${site}/login?faculty=1`, { waitUntil: "load" });
  await page.getByLabel("Email address").fill(studentEmail);
  await page.getByLabel("Password", { exact: true }).fill(studentPassword);
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await page.getByText(/not authorized for Faculty/i).waitFor();
  assert.equal((await page.evaluate(async () => (await fetch("/api/faculty")).status)), 401);

  // 4. Valid student password login -> student dashboard, blocked from /api/faculty (403) & /faculty
  await page.goto(`${site}/login`, { waitUntil: "load" });
  await page.getByLabel("Email address").fill(studentEmail);
  await page.getByLabel("Password", { exact: true }).fill(studentPassword);
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await page.waitForURL((u) => u.pathname === "/", { timeout: 15000 });
  assert.equal((await page.evaluate(async () => (await fetch("/api/state")).status)), 200);
  assert.equal((await page.evaluate(async () => (await fetch("/api/faculty")).status)), 403);
  await page.goto(`${site}/faculty`, { waitUntil: "load" });
  await page.waitForURL((u) => u.pathname === "/", { timeout: 10000 });

  // Sign out cleanly before faculty login test
  await page.evaluate(async () =>
    fetch("/api/auth/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "sign-out" }),
    }),
  );

  // 5. Valid faculty password login -> SFA portal (/faculty)
  await page.goto(`${site}/login?faculty=1`, { waitUntil: "load" });
  await page.getByLabel("Email address").fill(facultyEmail);
  await page.getByLabel("Password", { exact: true }).fill(facultyPassword);
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await page.waitForURL(/\/faculty/, { timeout: 15000 });
  await page.getByRole("button", { name: "Copy Code" }).waitFor();

  console.log("Live auth tests passed: valid student & faculty passwords, wrong password, unregistered email, unauthorized faculty denial, and role separation!");
} finally {
  await browser.close();
  await tables.deleteRow({ databaseId, tableId: "roles", rowId: facultyId }).catch(() => {});
  await tables.deleteRow({ databaseId, tableId: "faculty", rowId: facultyId }).catch(() => {});
  await users.delete({ userId: studentId }).catch(() => {});
  await users.delete({ userId: facultyId }).catch(() => {});
}
