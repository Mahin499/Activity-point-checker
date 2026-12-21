import { build } from "esbuild";
import { chromium } from "playwright-core";
import { Permission, Role } from "node-appwrite";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { command, type Profile } from "../lib/model";
import { type ScanResult, scanResult } from "../lib/extraction";
import { assess } from "../lib/assessment";
import { calculateLedger, eligible } from "../lib/engine";
import { bucketId } from "../lib/config";
import { PointUpDB } from "../lib/pointup-db";
import { MemoryAppwrite, scanKey } from "./appwrite-memory";

// This test consumes the actual result from the live Groq test. Use an isolated
// user and object store so the synthetic file never enters a student account.
export async function scanFlow(
  profile: Profile,
  scan: ScanResult,
  bytes: Buffer,
  eventKey: string,
) {
  const mem = new MemoryAppwrite();
  const uid = crypto.randomUUID();
  const db = new PointUpDB(mem.tables("admin"), uid);
  const storage = mem.storage(uid);
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const startProfile = {
      ...profile,
      college: "Test College",
      branch: "CSE",
    };
    await db.commit(
      { ...(await db.load()), profile: startProfile },
      0,
      [],
      { action: "profile", profile: startProfile },
    );
    if (scan.research) {
      const remembered = await db.remember(eventKey, scan.research);
      assert.deepEqual(remembered, scan.research);
    }
    const digest = createHash("sha256").update(bytes).digest("hex");
    const { outputFiles } = await build({
      stdin: {
        resolveDir: process.cwd(),
        loader: "tsx",
        contents: `
 import {createRoot} from "react-dom/client";
 import {useState} from "react";
 import Scanner from "./components/Scanner";
 import Library from "./components/Library";
 import {empty} from "./lib/model";
 import {calculateLedger} from "./lib/engine";
 function App(){
 const [state,set]=useState({...empty,profile:window.profile});
 const [id,select]=useState("");
 const save=async cmd=>{const entry=await window.saveEntry(cmd);set({...state,entries:[entry]});};
 const go=(page,id)=>select(id);
 return id?<><h1>Points {calculateLedger(state.profile,state.entries).progress}</h1><Library state={state} filter={id} uid={window.uid} go={go} save={save} editClaim={()=>{}}/></>:<Scanner state={state} uid={window.uid} go={go} save={save} filter="" ai/>;
 }
 createRoot(document.getElementById("test")).render(<App/>);
 `,
      },
      bundle: true,
      write: false,
      jsx: "automatic",
      tsconfig: "tsconfig.json",
      platform: "browser",
      plugins: [
        {
          name: "isolated-transport",
          setup(b) {
            b.onResolve({ filter: /^(?:@\/lib\/|\.\/)browser$/ }, () => ({
              path: "test",
              namespace: "transport",
            }));
            b.onLoad({ filter: /.*/, namespace: "transport" }, () => ({
              contents: `
 let blob;
 export const client=()=>({storage:{from:()=>({upload:async(key,file)=>{blob=file;await window.storeFile(key);return {data:{key}}},download:async()=>({data:blob})})}});
 export const request=(route,body)=>window.getScan(route,body);`,
            }));
          },
        },
      ],
    });
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
    });
    page.setDefaultTimeout(15000);
    await page.exposeFunction("storeFile", async (key: string) => {
      const fileId = key.split("/").pop()!;
      await storage.createFile({
        bucketId,
        fileId,
        file: new File([new Uint8Array(bytes)], "synthetic.jpg", {
          type: "image/jpeg",
        }),
        permissions: [Permission.read(Role.user(uid))],
      });
    });
    await page.exposeFunction(
      "getScan",
      async (route: string, body: { id: string; consent: boolean }) => {
        assert.equal(route, "scan");
        assert.ok(body.consent);
        const keyDigest = scanKey(digest);
        await db.start(body.id, keyDigest);
        await db.finish(body.id, keyDigest, scan);
        return scan;
      },
    );
    await page.exposeFunction("saveEntry", async (input: unknown) => {
      const parsed = command.parse(input);
      assert.equal(parsed.action, "save");
      assert.equal(parsed.claim.files[0].hash, digest);
      const job = await db.job(scanKey(digest));
      assert.ok(job);
      const entry = assess(
        parsed.claim,
        [scanResult.parse(job.output)],
        [],
      );
      const current = await db.load();
      assert.ok(current.profile);
      const ledger = calculateLedger(current.profile, [entry]);
      await db.commit(
        { ...current, entries: [entry] },
        current.revision,
        ledger.rows,
        { ...parsed, claim: entry },
      );
      return (await db.load()).entries[0];
    });
    await page.route("https://scan.test/", (r) =>
      r.fulfill({ contentType: "text/html", body: '<main id="test"></main>' }),
    );
    await page.goto("https://scan.test/");
    await page.evaluate((data) => Object.assign(window, data) && true, {
      profile,
      uid,
    });
    await page.addScriptTag({ content: outputFiles[0].text });
    await page
      .locator("input[type=file]")
      .setInputFiles({
        name: "synthetic.jpg",
        mimeType: "image/jpeg",
        buffer: bytes,
      });
    await page.getByRole("button", { name: "Check with Groq" }).click();
    await page.getByText("Points 35").waitFor();
    const dialog = page.getByRole("dialog");
    await dialog.getByText(eligible).waitFor();
    assert.match(await dialog.innerText(), /National level/);
    assert.equal(
      await dialog.locator("a[href]").first().getAttribute("href"),
      scan.research!.sources[0].url,
    );
    assert.match(
      await dialog.innerText(),
      /Category remaining after saving · 5/,
    );
    const savedLedger = mem.readRaw<{ rows: Array<{ points: number }> }>(
      "ledger",
      uid,
    );
    assert.equal(savedLedger?.rows[0].points, 35);
    console.log(
      "Chrome automatic save, evidence display, Appwrite PointUpDB persistence and dashboard recalculation passed",
    );
  } finally {
    await browser.close();
  }
}
