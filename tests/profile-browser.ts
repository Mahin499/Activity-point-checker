import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { build } from "esbuild";
import { command, initial } from "../lib/model";
import { calculateLedger } from "../lib/engine";
import { PointUpDB } from "../lib/pointup-db";
import { MemoryAppwrite } from "./appwrite-memory";

// Exercise the real React form, validation and Appwrite PointUpDB commit with an isolated identity.
async function run() {
  const { outputFiles } = await build({
    stdin: {
      loader: "tsx",
      resolveDir: process.cwd(),
      contents: `
import {createRoot} from "react-dom/client";
import {ProfileForm} from "./components/Profile";
const root=createRoot(document.getElementById("profile"));
window.readProfile().then(p=>root.render(<ProfileForm profile={p} save={window.saveProfile}/>));
`,
    },
    tsconfig: "tsconfig.json",
    jsx: "automatic",
    bundle: true,
    platform: "browser",
    define: { "process.env": "{}" },
    write: false,
  });
  const mem = new MemoryAppwrite();
  const uid = crypto.randomUUID();
  const db = new PointUpDB(mem.tables("admin"), uid);
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
    });
    page.on("pageerror",e=>console.error(e.message));
    const email = "profile-test@example.com";
    await page.exposeFunction("readProfile", async () => {
      const state = await db.load();
      return state.profile ?? { ...initial, email };
    });
    await page.exposeFunction("saveProfile", async (raw: unknown) => {
      const cmd = command.parse(raw);
      assert.equal(cmd.action, "profile");
      cmd.profile.email = email;
      const state = await db.load();
      await db.commit(
        { ...state, profile: cmd.profile },
        state.revision,
        calculateLedger(cmd.profile, state.entries).rows,
        cmd,
      );
    });
    await page.route("http://profile.test/", (r) =>
      r.fulfill({
        contentType: "text/html",
        body: '<main id="profile"></main>',
      }),
    );
    await page.goto("http://profile.test/");
    const mount = () => page.addScriptTag({ content: outputFiles[0].text });
    await mount();
    const field = (name: string) => page.getByLabel(name, { exact: true });
    await field("Student name").waitFor();
    assert.equal(
      await page
        .getByText(/interests|hours available|admission year|apply asiet/i)
        .count(),
      0,
    );
    assert.deepEqual(
      await field("Semester").locator("option").allTextContents(),
      ["S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8"],
    );
    await field("Programme").selectOption("B.Des");
    await field("Semester").selectOption("11");
    await field("Programme").selectOption("B.Tech");
    assert.equal(await field("Semester").inputValue(), "8");
    await field("Semester").selectOption("5");
    await field("Student name").fill("Test Student");
    await field("KTU registration number").fill("TEST24");
    await field("College").fill("ASIET");
    await field("Branch / Department").fill("Electrical");
    await field("Admission date").fill("2024-08-01");
    await field("Programme end date").fill("2028-06-30");
    const save = async () => {
      await page.getByRole("button", { name: "Save profile" }).click();
      await page.getByRole("status").waitFor();
      assert.equal(
        await page.getByRole("status").textContent(),
        "Profile saved.",
      );
    };
    await save();
    const first = await db.load();
    assert.ok(first.profile);
    assert.equal(first.profile.admissionYear, 2024);
    assert.equal(first.revision, 1);
    await page.reload();
    await mount();
    assert.equal(await field("College").inputValue(), "ASIET");
    assert.equal(await field("Semester").inputValue(), "5");
    await field("Admission date").fill("2025-07-15");
    await field("Semester").selectOption("6");
    await save();
    const second = await db.load();
    assert.equal(second.revision, 2);
    assert.deepEqual(second.profile, {
      ...first.profile,
      admission: "2025-07-15",
      admissionYear: 2025,
      semester: 6,
    });
    console.log(
      "Profile setup, S1–S8, programme switch, save, reload and edit passed in Chrome with Appwrite PointUpDB.",
    );
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
