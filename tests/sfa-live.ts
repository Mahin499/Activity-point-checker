// Opt-in integration check. Only generated accounts and synthetic private documents are written.
import assert from "node:assert/strict";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import {
  Client,
  Users,
  Storage,
  TablesDB,
  Query,
  Role,
  Permission,
} from "node-appwrite";
import { InputFile } from "node-appwrite/file";
import sharp from "sharp";
import { chromium, type Browser } from "playwright-core";
import { projectId, endpoint, bucketId, databaseId } from "../lib/config";
import { PointUpDB, rowKey } from "../lib/pointup-db";
import { enroll, staffKey } from "../lib/sfa-store";
import { type Faculty, type Portal } from "../lib/review";
import { blank, initial, type State, type Entry } from "../lib/model";
import { calculateLedger } from "../lib/engine";
import { assessmentFixture } from "./fixtures/flowvision";
import { classify } from "../lib/classifier";
import { fillFromScans, assess } from "../lib/assessment";
import { scanResult } from "../lib/extraction";
import { scanKey } from "./appwrite-memory";
import { hmacHex } from "../lib/auth-helpers";

const base = "http://localhost:3001";
async function main() {
  const key = process.env.APPWRITE_API_KEY;
  if (!key || process.env.SFA_LIVE !== "1")
    throw Error("Opt in and provide the Appwrite server key.");
  const client = new Client()
    .setEndpoint(endpoint)
    .setProject(projectId)
    .setKey(key);
  const users = new Users(client),
    tables = new TablesDB(client),
    storage = new Storage(client);
  const start = new Date(Date.now() - 60000).toISOString();
  const ids: string[] = [],
    files: string[] = [],
    rows: { tableId: string; rowId: string }[] = [];
  const track = (tableId: string, rowId: string) =>
    rows.push({ tableId, rowId });
  let browser: Browser | undefined;
  const college = "Synthetic Test College";
  const p = {
    ...initial,
    name: "Mira A K",
    register: "TEST1234",
    branch: "CS",
    college,
    semester: 4,
    admission: "2024-06-01",
    graduation: "2028-06-01",
  };
  async function identity(faculty = false) {
    const id = randomUUID(),
      email = "qa-" + id + "@example.com",
      password = randomBytes(24).toString("hex") + "!Az";
    await users.create({
      userId: id,
      email,
      password,
      name: faculty ? "Test Advisor" : p.name,
    });
    ids.push(id);
    await users.updateEmailVerification({
      userId: id,
      emailVerification: true,
    });
    const db = new PointUpDB(tables, id);
    for (const t of [
      "students",
      "ledger",
      "faculty",
      "assignments",
      "rosters",
      "sfa_inbox",
      "verifications",
      "roles",
    ])
      track(t, id);
    track("limits", rowKey("quota", "sfa:" + id));
    track("limits", rowKey("quota", hmacHex(key!, "password:" + email)));
    if (faculty) {
      await enroll(db, {
        name: "Test Advisor",
        department: "CS",
        college,
        number: id,
        email,
      });
      track("faculty_ids", staffKey({ college, number: id }));
      track("sfa_codes", rowKey((await db.read<Faculty>("faculty", id))!.code));
    }
    let cookie = "";
    async function api<T = unknown>(
      route: string,
      body?: unknown,
      expected = 200,
    ): Promise<T> {
      const res = await fetch(base + "/api/" + route, {
        method: body ? "POST" : "GET",
        headers: { origin: base, "content-type": "application/json", cookie },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (res.status !== expected) {
        const message = (await res.json().catch(() => ({}))).error;
        throw Error(
          route.split("?")[0] +
            " got " +
            res.status +
            " expected " +
            expected +
            " " +
            (message || ""),
        );
      }
      if (route === "auth/session" && res.headers.get("set-cookie"))
        cookie = res.headers.get("set-cookie")!.split(";")[0];
      if (route.includes("document?") && res.ok)
        return new Uint8Array(await res.arrayBuffer()) as T;
      return res.json() as Promise<T>;
    }
    const login = () =>
      api("auth/session", { action: "sign-in", email, password });
    await login();
    if (!faculty)
      await api("state", {
        revision: 0,
        cmd: { action: "profile", profile: p },
      });
    return { id, email, password, db, api, login };
  }
  try {
    assert.equal((await fetch(base + "/api/faculty")).status, 401);
    const f = await identity(true),
      g = await identity(true),
      s = await identity(),
      t = await identity();
    await s.api("faculty", undefined, 403);
    await f.api("state", undefined, 403);
    const code = (await f.api<Portal>("faculty")).profile.code;
    console.log("PASS verified accounts, login, route protection");
    const makeDocument = async (n: number) => {
      const bytes = await sharp({
        create: {
          width: 360,
          height: 200,
          channels: 3,
          background: { r: n, g: 155, b: 210 },
        },
      })
        .png()
        .toBuffer();
      const hash = createHash("sha256").update(bytes).digest("hex"),
        id = randomUUID();
      await storage.createFile({
        bucketId,
        fileId: id,
        file: InputFile.fromBuffer(bytes, "evidence.png"),
        permissions: [Permission.read(Role.user(s.id))],
      });
      files.push(id);
      return { name: "evidence.png", id, hash, type: "image/png" as const };
    };
    const draft = async (n: number, color = n) => {
      const input = {
        ...assessmentFixture,
        title: "Logic Sprint " + n + ".0",
        organizer: "IEEE SB Example College",
        parentEvent: "",
        parentType: "" as const,
        levelTarget: "activity" as const,
        scopeProof: "",
        level: "",
        issuer: "Example College",
        code: "2.3",
        event_mode: "online" as const,
        issuing_college: "Example College",
        evidence:
          "Participated in an online technical problem-solving challenge.",
      };
      const scan = scanResult.parse({
        ...(await classify(input, async () => undefined, p)),
        references: [],
        authority: "unconfirmed",
      });
      const file = await makeDocument(color);
      const digest = scanKey(file.hash);
      track("scans", rowKey(s.id, digest));
      await s.db.finish(file.id, digest, scan);
      const claim = fillFromScans(
        { ...blank(4), files: [file] },
        [scan],
        [],
        p,
      );
      return { claim, entry: assess(claim, [scan], [], p) };
    };
    const legacy = await draft(1);
    const state = async () => (await s.api<{ state: State }>("state")).state;
    const before = await state();
    before.entries = [legacy.entry];
    assert.equal(calculateLedger(p, before.entries).provisional, 5);
    await s.db.commit(
      { ...before, revision: before.revision + 1 },
      before.revision,
      calculateLedger(p, before.entries).rows,
    );
    await s.api("sfa", { action: "verify", code: "invalid" }, 400);
    await s.api("sfa", { action: "verify", code });
    assert.equal((await f.api<Portal>("faculty")).students.length, 0);
    await s.api("sfa", { action: "link", code });
    browser = await chromium.launch({ channel: "chrome" });
    const studentPage = await browser.newPage({
      viewport: { width: 390, height: 844 },
    });
    await studentPage.goto(base + "/login");
    await studentPage.getByRole("button", { name: "Use password" }).click();
    await studentPage.locator("input[type=email]").fill(t.email);
    await studentPage.locator("input[type=password]").fill(t.password);
    await studentPage
      .getByRole("button", { name: "Sign in", exact: true })
      .click();
    await studentPage
      .getByRole("button", { name: "Profile", exact: true })
      .last()
      .click();
    await studentPage.getByPlaceholder("SFA-…").fill(code);
    await studentPage.getByRole("button", { name: "Verify code" }).click();
    await studentPage
      .getByRole("button", { name: "Confirm connection" })
      .click();
    await studentPage.getByText("Connected", { exact: true }).waitFor();
    await studentPage.close();
    await s.api("sfa", { action: "link", code }, 409);
    const old = (await state()).entries[0];
    assert.equal(old.sfa?.estimated, 5);
    assert.equal((await f.api<Portal>("faculty")).students.length, 2);
    assert.equal((await g.api<Portal>("faculty")).students.length, 0);
    const submit = async (claim: Entry) =>
      (
        await s.api<{ state: State }>("state", {
          cmd: { action: "save", claim },
          revision: (await state()).revision,
        })
      ).state.entries[0];
    const fresh = await submit((await draft(2)).claim);
    assert.equal(fresh.sfa?.estimated, 5);
    const action = (e: Entry, verb = "approve") => ({
      studentId: s.id,
      activityId: e.id,
      requestId: e.sfa!.requestId,
      action: verb,
      reason: "Synthetic test evidence",
    });
    const route =
      "faculty/document?" +
      new URLSearchParams({
        studentId: s.id,
        requestId: old.sfa!.requestId,
        fileId: old.files[0].id,
      });
    await g.api(route, undefined, 403);
    await g.api("faculty", action(old), 403);
    assert.ok((await f.api<Uint8Array>(route)).length);
    console.log(
      "PASS link, legacy and new requests, private storage and faculty isolation",
    );
    await f.api("faculty", action(fresh, "evidence"));
    const revised = await submit({
      ...fresh,
      files: [...fresh.files, (await draft(2, 3)).claim.files[0]],
    });
    assert.notEqual(revised.sfa?.requestId, fresh.sfa?.requestId);
    await f.api("faculty", action(fresh), 409);
    await f.api("faculty", action(revised, "reject"));
    assert.equal(calculateLedger(p, (await state()).entries).provisional, 5);
    await f.api("faculty", { ...action(old), points: 100 }, 400);
    await f.api("faculty", { ...action(old), preview: true });
    assert.equal((await state()).entries[1].sfa?.status, "Pending");

    const page = await browser.newPage({
      viewport: { width: 375, height: 812 },
      isMobile: true,
      hasTouch: true,
    });
    console.log(
      "PASS evidence resubmission, stale requests, rejection, strict input and preview",
    );
    await page.goto(base + "/login?faculty=1");
    await page.locator("input[type=email]").fill(f.email);
    await page.locator("input[type=password]").fill(f.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByRole("button", { name: "Copy Code" }).waitFor();
    const fits = () =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1,
      );
    assert.ok(await fits(), "mobile dashboard width");
    await page
      .getByRole("navigation")
      .getByText("Certificate Verification")
      .click();
    await page.locator(".sfa-row").first().click();
    await page.getByText("evidence.png", { exact: true }).first().click();
    await page.locator(".preview img").waitFor();
    await page.getByText("Zoom in", { exact: true }).click();
    await page
      .getByRole("dialog", { name: "Document preview" })
      .getByLabel("Close")
      .click();
    assert.ok(await fits(), "mobile verification width");
    await page.getByText("Review approval points").click();
    await page.getByText("Approve · 5 pts").click();
    await page.getByText("Approved · 1", { exact: true }).waitFor();
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.getByRole("navigation").getByText("Dashboard").click();
    assert.ok(await fits());
    await f.api("faculty", action(old), 409);
    await s.api("auth/session", { action: "sign-out" });
    await s.login();
    const final = await state(),
      result = calculateLedger(p, final.entries);
    assert.equal(result.progress, 5);
    assert.equal(result.provisional, 0);
    assert.equal(result.rows[0].status, "SFA Rejected");
    assert.equal(result.rows[1].status, "SFA Approved");
    assert.ok(final.notices.some((n) => n.message.includes("Points updated")));
    console.log(
      "PASS mobile and desktop Chrome, zoom, evidence, rejection, approval, replay, logout and persistence",
    );
  } finally {
    await browser?.close();
    let failures = 0;
    for (const tableId of ["sfa_audit", "verification_history"]) {
      const recent = await tables.listRows({
        databaseId,
        tableId,
        queries: [
          Query.greaterThanEqual("$createdAt", start),
          Query.limit(100),
        ],
      });
      for (const row of recent.rows) {
        const v = JSON.parse(row.payload);
        if (
          ids.includes(v.studentId) ||
          ids.includes(v.facultyId) ||
          ids.includes(v.actor)
        )
          track(tableId, row.$id);
      }
    }
    for (const fileId of files)
      await storage.deleteFile({ bucketId, fileId }).catch(() => failures++);
    for (let i = 0; i < rows.length; i += 5)
      await Promise.all(
        rows.slice(i, i + 5).map((row) =>
          tables.deleteRow({ databaseId, ...row }).catch((e) => {
            if (e.code !== 404) failures++;
          }),
        ),
      );
    for (const userId of ids)
      await users.delete({ userId }).catch(() => failures++);
    if (failures)
      throw Error("Fixture cleanup failed for " + failures + " items.");
    console.log(
      "Removed temporary identities, rows and documents",
      ids.length,
      files.length,
    );
  }
}
main().catch((e) => {
  console.error(
    e.type || e.name,
    e.code || "",
    String(e.message)
      .replace(/[\w.-]+@example.com/g, "[test email]")
      .slice(0, 230),
    e.stack?.split("\n").find((line: string) => line.includes("sfa-live.ts")),
  );
  process.exitCode = 1;
});
