import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import { Permission, Role } from "node-appwrite";
import { createHash } from "node:crypto";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { readFileSync } from "node:fs";
import sharp from "sharp";
import { bucketId } from "../lib/config";
import { PointUpDB } from "../lib/pointup-db";
import { MemoryAppwrite, scanKey } from "./appwrite-memory";
import { assess } from "../lib/assessment";
import { classify } from "../lib/classifier";
import {
  calculateLedger,
  eligible,
  provisional,
} from "../lib/engine";
import { scanResult, type ScanResult } from "../lib/extraction";
import { command, empty, initial } from "../lib/model";
import { assessmentFixture } from "./fixtures/flowvision";
import { combineResearch, publicEvent } from "../lib/event-search";

test("Flowvision provisional save, dashboard totals, OCR correction, and automatic conversion work in Chrome", () =>
  browserFlow("flowvision"));
test("Chrome auto-fills inferred state scope and saves 10 provisional points with public evidence", () =>
  browserFlow("scope"));
test("Chrome handles external online IEEE SB CECTL event with Zonal default, live State/National reach recalculation, and detection messaging", () =>
  browserFlow("external-online"));
async function browserFlow(mode: "flowvision" | "scope" | "external-online") {
  const scopeTest = mode === "scope";
  const externalOnlineTest = mode === "external-online";
  const mem = new MemoryAppwrite();
  const uid = crypto.randomUUID();
  const db = new PointUpDB(mem.tables("admin"), uid);
  const storage = mem.storage(uid);
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const profile = {
      ...initial,
      name: "Mira A K",
      email: "mira@example.org",
      register: "KTU24CS001",
      college: "ASIET, Kalady",
      branch: "CSE",
      semester: 4,
      admission: "2024-08-01",
      graduation: "2028-06-30",
    };
    await db.commit({ ...empty, profile }, 0, [], {
      action: "profile",
      profile,
    });

    const imgA = await sharp({
      create: { width: 300, height: 180, channels: 3, background: "white" },
    })
      .jpeg()
      .toBuffer();
    const imgB = await sharp({
      create: { width: 320, height: 180, channels: 3, background: "ivory" },
    })
      .jpeg()
      .toBuffer();
    const hashA = createHash("sha256").update(imgA).digest("hex");
    const hashB = createHash("sha256").update(imgB).digest("hex");

    // Simulate OCR extraction with minor OCR typos in title, parentEvent and holder.
    const rawClassified = externalOnlineTest
      ? await classify(
          {
            ...assessmentFixture,
            title: "Cybersecurity Tech Talk",
            parentType: "",
            parentEvent: "",
            levelTarget: "activity",
            level: "",
            scopeProof: "",
            code: "",
            organizer: "IEEE SB, CECTL",
            issuer: "IEEE SB CECTL",
            evidence:
              "Participated in an online technical talk on cybersecurity organized by IEEE SB CECTL.",
          },
          async () => undefined,
          profile,
        )
      : scopeTest
        ? await classify(
            {
              ...assessmentFixture,
              title: "Sample Logic Sprint 1.0",
              parentType: "",
              parentEvent: "",
              levelTarget: "activity",
              level: "",
              scopeProof: "",
              code: "2.3",
              organizer: "IEEE SB Sample Campus",
              evidence:
                "Participated in a technical problem-solving competition.",
            },
            async (scan) =>
              combineResearch(
                publicEvent(scan, profile)!,
                "",
                [],
                ["Kollam", "Kottayam", "Kannur"].map((district, i) => ({
                  url:
                    "https://www.linkedin.com/posts/test-fixture-activity-10000000000000000" +
                    i +
                    "-x",
                  title:
                    "I participated in Sample Logic Sprint 1.0 by IEEE SB Sample Campus representing " +
                    ["Alpha", "Beta", "Gamma"][i] +
                    " College, " +
                    district +
                    ".",
                })),
              ),
            profile,
          )
        : await classify(
            {
              ...assessmentFixture,
              title: "Flowvison Hackthon",
              parentEvent: "Bramha 26",
              holder: "M1RA A.K.",
              code: "3.15",
            },
            async () => undefined,
            profile,
          );
    const scanA = scanResult.parse({
      ...rawClassified,
      references: [],
      authority: "unconfirmed",
    });

    const approvalClassified = await classify(
      {
        ...assessmentFixture,
        title: assessmentFixture.parentEvent!,
        holder: "",
        parentEvent: "",
        outcome: "unknown",
        issuer: "KTU",
        approvalProof: "KTU approved all technical competitions of Brahma '26.",
      },
      async () => undefined,
    );
    const scanB = scanResult.parse({
      ...approvalClassified,
      references: [],
      authority: "unconfirmed",
    });

    const source = "app/style.css";
    const { css } = await postcss([tailwind()]).process(
      readFileSync(source, "utf8"),
      { from: source },
    );
    const { outputFiles } = await build({
      stdin: {
        resolveDir: process.cwd(),
        loader: "tsx",
        contents: `
import { createRoot } from "react-dom/client";
import { useState } from "react";
import Home from "./components/Home";
import Scanner from "./components/Scanner";
import Library from "./components/Library";
import { empty } from "./lib/model";
import { calculateLedger } from "./lib/engine";
function App() {
  const [state, set] = useState({ ...empty, profile: window.profile, revision: 1 });
  const [tab, setTab] = useState("Scan");
  const [filter, setFilter] = useState("");
  const [edit, setEdit] = useState();
  const l = calculateLedger(state.profile, state.entries);
  const save = async (cmd) => {
    const next = await window.saveEntry(cmd);
    set(next);
  };
  const go = (page, f = "") => { setTab(page); setFilter(f); setEdit(undefined); };
  return (
    <div>
      <nav>
        <button onClick={() => go("Home")}>Home</button>
        <button onClick={() => go("Scan")}>Scan</button>
        <button onClick={() => go("Certificates")}>Certificates</button>
      </nav>
      {tab === "Home" && <Home state={state} l={l} go={go} view={(e) => go("Certificates", e.id)} info={() => {}} />}
      {tab === "Scan" && <Scanner key={edit?.id || filter} state={state} uid={window.uid} save={save} go={go} ai edit={edit} filter={filter} />}
      {tab === "Certificates" && <Library key={filter} state={state} uid={window.uid} save={save} go={go} filter={filter} editClaim={(x) => { setTab("Scan"); setEdit(x); }} />}
    </div>
  );
}
createRoot(document.getElementById("test")).render(<App />);
`,
      },
      bundle: true,
      write: false,
      jsx: "automatic",
      tsconfig: "tsconfig.json",
      platform: "browser",
      plugins: [
        {
          name: "flowvision-transport",
          setup(b) {
            b.onResolve({ filter: /^(?:@\/lib\/|\.\/)browser$/ }, () => ({
              path: "test",
              namespace: "transport",
            }));
            b.onLoad({ filter: /.*/, namespace: "transport" }, () => ({
              contents: `
const blobs = new Map();
export const client = () => ({
  storage: {
    from: () => ({
      upload: async (key, file) => {
        blobs.set(key, file);
        const buf = new Uint8Array(await file.arrayBuffer());
        await window.storeFile(key, Array.from(buf));
        return { data: { key } };
      },
      download: async (key) => ({ data: blobs.get(key) })
    })
  }
});
export const request = (route, body) => window.apiCall(route, body);`,
            }));
          },
        },
      ],
    });

    const keyToHash = new Map<string, string>();
    const scanByHash = new Map<string, ScanResult>([
      [hashA, scanA],
      [hashB, scanB],
    ]);
    let revision = 1;

    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.setDefaultTimeout(15000);

    await page.exposeFunction(
      "storeFile",
      async (key: string, bytes: number[]) => {
        const buf = Buffer.from(bytes);
        const h = createHash("sha256").update(buf).digest("hex");
        keyToHash.set(key, h);
        const fileId = key.split("/").pop()!;
        await storage.createFile({
          bucketId,
          fileId,
          file: new File([new Uint8Array(buf)], "certificate.jpg", {
            type: "image/jpeg",
          }),
          permissions: [Permission.read(Role.user(uid))],
        });
      },
    );

    await page.exposeFunction(
      "apiCall",
      async (
        route: string,
        body: {
          id: string;
          consent: boolean;
          corrections?: Record<string, string>;
        },
      ) => {
        assert.ok(body.consent);
        const key = `${uid}/${body.id}`;
        const h = keyToHash.get(key)!;
        const base = scanByHash.get(h)!;
        if (route === "scan") {
          const digest = scanKey(h);
          const cached = await db.job(digest);
          if (cached) return cached.output;
          await db.start(body.id, digest);
          await db.finish(body.id, digest, base);
          return base;
        }
        if (route === "classify") {
          const {
            classification: _c,
            research: _r,
            references,
            authority,
            ...rest
          } = base;
          void _c;
          void _r;
          const refreshed = await classify(
            {
              ...rest,
              title: body.corrections?.title || rest.title,
              parentEvent: body.corrections?.parentEvent || rest.parentEvent,
              organizer: body.corrections?.organizer || rest.organizer,
              holder: body.corrections?.holder || rest.holder,
              code: body.corrections?.code || rest.code,
            },
            async () => undefined,
          );
          return { ...refreshed, references, authority };
        }
        throw Error("Unexpected route: " + route);
      },
    );

    await page.exposeFunction("saveEntry", async (input: unknown) => {
      const parsed = command.parse(input);
      assert.equal(parsed.action, "save");
      const docs: ScanResult[] = [];
      for (const f of parsed.claim.files) {
        const job = await db.job(scanKey(f.hash));
        assert.ok(job);
        docs.push(scanResult.parse(job.output));
      }
      const current = await db.load();
      const entry = assess(parsed.claim, docs, [], profile);
      const all = [entry, ...current.entries.filter((x) => x.id !== entry.id)];
      const ledger = calculateLedger(profile, all);
      await db.commit(
        { ...current, entries: all },
        revision,
        ledger.rows,
        { ...parsed, claim: entry },
      );
      revision += 1;
      return await db.load();
    });

    await page.route("https://flowvision.test/", (r) =>
      r.fulfill({
        contentType: "text/html",
        body: '<main id="test"></main>',
      }),
    );
    await page.goto("https://flowvision.test/");
    await page.addStyleTag({ content: css });
    await page.evaluate((data) => Object.assign(window, data) && true, {
      profile,
      uid,
    });
    await page.addScriptTag({ content: outputFiles[0].text });

    // Step 1: Upload Flowvision certificate with OCR typos and run Groq scan.
    await page.locator("input[type=file]").setInputFiles({
      name: "flowvision.jpg",
      mimeType: "image/jpeg",
      buffer: imgA,
    });
    await page.getByRole("button", { name: "Analyze with AI" }).click();
    if (externalOnlineTest) {
      await page.getByText(/Group II · Rule 2\.3/).waitFor();
      assert.equal(
        await page.getByLabel("Issuing college").inputValue(),
        "College of Engineering Cherthala",
      );
      assert.equal(await page.getByLabel("Event mode").inputValue(), "online");
      assert.equal(
        await page.getByLabel("Registration reach").inputValue(),
        "multi_college_zonal",
      );
      assert.equal(await page.getByLabel("Event level").inputValue(), "Zonal");
      const zText = await page.locator(".sticky-card").innerText();
      assert.match(zText, /Estimated Points: 5 pts · Pending SFA Verification/);
      assert.match(zText, /External college · Online \(open registration\)/);
      assert.match(
        zText,
        /Possible State \(10 pts\) \/ National \(15 pts\) — attach the event poster or brochure confirming All-Kerala or National scope for SFA verification\./,
      );

      // Change reach to All-Kerala (State) and confirm live recalculation + recommendation.
      await page
        .getByLabel("Registration reach")
        .selectOption("all_kerala_state");
      assert.equal(await page.getByLabel("Event level").inputValue(), "State");
      const sText = await page.locator(".sticky-card").innerText();
      assert.match(
        sText,
        /Estimated Points: 10 pts · Pending SFA Verification/,
      );
      assert.match(
        sText,
        /Evidence recommended: attach event announcement\/poster/,
      );

      // Change reach to National and confirm live recalculation + recommendation.
      await page.getByLabel("Registration reach").selectOption("national");
      assert.equal(
        await page.getByLabel("Event level").inputValue(),
        "National",
      );
      const nText = await page.locator(".sticky-card").innerText();
      assert.match(
        nText,
        /Estimated Points: 15 pts · Pending SFA Verification/,
      );
      assert.match(
        nText,
        /Evidence recommended: attach event announcement\/poster/,
      );

      await page
        .getByRole("button", { name: "Save provisional points" })
        .click();
      await page
        .getByRole("dialog")
        .getByText(provisional, { exact: true })
        .waitFor();
      await page.getByRole("button", { name: "Close" }).click();
      const extLedger = mem.readRaw<{
        rows: Array<{ points: number; provisional: number }>;
      }>("ledger", uid);
      assert.deepEqual(
        extLedger?.rows.map(({ points, provisional: prov }) => ({
          points,
          provisional: prov,
        })),
        [{ points: 0, provisional: 15 }],
      );
      assert.deepEqual(pageErrors, []);
      return;
    }
    if (scopeTest) {
      await page.getByText(/Group II · Rule 2\.3/).waitFor();
      assert.equal(
        await page.getByLabel("Event level").inputValue(),
        "State",
      );
      assert.equal(
        await page.getByLabel("Certificate-stated level").inputValue(),
        "Not stated on certificate",
      );
      assert.equal(await page.locator(".event-evidence a").count(), 3);
      await page
        .getByRole("button", { name: "Save provisional points" })
        .click();
      await page
        .getByRole("dialog")
        .getByText(provisional, { exact: true })
        .waitFor();
      await page.getByRole("button", { name: "Close" }).click();
      await page.getByRole("button", { name: "Home", exact: true }).click();
      await page.getByText(/Estimated with provisional/).waitFor();
      assert.match(
        await page.locator(".sections").innerText(),
        /\+10 provisional · est\. 10 \/ 40/,
      );
      const scopeLedger = mem.readRaw<{
        rows: Array<{ points: number; provisional: number }>;
      }>("ledger", uid);
      assert.deepEqual(
        scopeLedger?.rows.map(({ points, provisional: prov }) => ({
          points,
          provisional: prov,
        })),
        [{ points: 0, provisional: 10 }],
      );
      assert.deepEqual(pageErrors, []);
      return;
    }
    await page.getByText(/Group II · Rule 2\.1/).waitFor();

    // Verify Rule 2.1 explanation is shown instead of Rule 3.15, and levels are distinguished.
    const scannerText = await page.locator(".sticky-card").innerText();
    assert.match(scannerText, /Group II · Rule 2\.1/);
    assert.doesNotMatch(scannerText, /Rule 3\.15 requires/);
    assert.match(scannerText, /Certificate-stated level · National/);
    assert.match(scannerText, /No independent confirmation/);

    // Step 2: Correct OCR typos in Activity name, Parent festival, and Certificate holder.
    await page.getByLabel("Activity name").fill("Flowvision Hackathon");
    await page
      .getByLabel("Parent festival / umbrella event")
      .fill("Brahma '26");
    await page.getByLabel("Certificate holder").fill("Mira A K");
    await page.getByText(/Estimated Points: 20 pts/).waitFor();
    await page.getByRole("button", { name: /Re-check event & rules/ }).click();
    await page.getByText(/Re-checked: 20 provisional pts/).waitFor();

    // Step 3: Save provisional points and verify dashboard recalculates automatically.
    await page.getByRole("button", { name: "Save provisional points" }).click();
    await page
      .getByRole("dialog")
      .getByText(provisional, { exact: true })
      .waitFor();
    await page.getByRole("button", { name: "Close" }).click();
    await page.getByRole("button", { name: "Home", exact: true }).click();
    await page.getByText(/Estimated with provisional/).waitFor();
    const homeText = await page.locator(".sections").innerText();
    assert.match(homeText, /0 \/ 120/);
    assert.match(homeText, /20\s+Provisional/);
    assert.match(homeText, /20 \/ 120 \(17%\)/);
    assert.match(homeText, /\+20 provisional · est\. 20 \/ 40/);

    const provLedger = mem.readRaw<{
      rows: Array<{ points: number; status: string; provisional: number }>;
    }>("ledger", uid);
    assert.equal(provLedger?.rows[0].points, 0);
    assert.equal(provLedger?.rows[0].status, provisional);
    assert.equal(provLedger?.rows[0].provisional, 20);

    // Step 4: Edit saved provisional activity, attach KTU approval notice, and convert automatically.
    await page
      .getByRole("button", { name: "Certificates", exact: true })
      .click();
    await page.getByText("Flowvision Hackathon").first().click();
    await page.getByRole("button", { name: "Edit" }).click();
    await page.locator("input[type=file]").setInputFiles({
      name: "ktu-approval.jpg",
      mimeType: "image/jpeg",
      buffer: imgB,
    });
    await page.getByRole("button", { name: "Analyze with AI" }).click();
    await page.getByRole("dialog").getByText(eligible).waitFor();
    await page.getByRole("button", { name: "Close" }).click();

    await page.getByRole("button", { name: "Home", exact: true }).click();
    await page
      .getByText(/20 \/ 120/)
      .first()
      .waitFor();
    const updatedHome = await page.locator(".sections").innerText();
    assert.match(updatedHome, /20\s+Confirmed/);
    assert.match(updatedHome, /0\s+Provisional/);
    assert.doesNotMatch(updatedHome, /Estimated with provisional/);

    const eligLedger = mem.readRaw<{
      rows: Array<{ points: number; status: string }>;
    }>("ledger", uid);
    assert.equal(eligLedger?.rows[0].points, 20);
    assert.equal(eligLedger?.rows[0].status, eligible);
    assert.deepEqual(pageErrors, []);
  } finally {
    await browser.close();
  }
}
