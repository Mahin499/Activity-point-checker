import { chromium, webkit, devices } from "playwright-core";
import { readFileSync, mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { build } from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";

mkdirSync("tmp", { recursive: true });
const source = "app/style.css";
const { css } = await postcss([tailwind()]).process(
  readFileSync(source, "utf8"),
  { from: source },
);
const font = readFileSync(
  "node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
  "base64",
);
const { outputFiles } = await build({
  stdin: {
    loader: "tsx",
    resolveDir: process.cwd(),
    contents: `
 import {createRoot} from 'react-dom/client';
 import Tracker from './components/Tracker';
 createRoot(document.getElementById('app')).render(<Tracker name="Demo" email="demo@example.org"/>);
 `,
  },
  external: ["crypto"],
  jsx: "automatic",
  tsconfig: "tsconfig.json",
  bundle: true,
  platform: "browser",
  write: false,
  define: { "process.env.NODE_ENV": '"test"' },
  banner: { js: 'window.process={env:{NODE_ENV:"test"}};' },
});
const tabs = ["Home", "Scan", "Certificates", "Explore", "Profile"];
for (const [device, engine, dimensions] of [
  [
    "Pixel 7",
    chromium,
    [
      [360, 780],
      [412, 839],
      [844, 390],
    ],
  ],
  [
    "iPhone 14",
    webkit,
    [
      [320, 568],
      [390, 844],
      [844, 390],
    ],
  ],
  [
    "desktop",
    chromium,
    [
      [1440, 900],
      [1024, 768],
      [768, 850],
    ],
  ],
]) {
  const browser = await engine.launch(
    engine === chromium ? { channel: "chrome" } : {},
  );
  try {
    const mobile = device !== "desktop";
    const page = await browser.newPage({
      ...devices[device],
      deviceScaleFactor: 1,
    });
    const errors = [];
    page.on("pageerror", (e) => {
      console.error(e.message);
      errors.push(e.message);
    });
    page.setDefaultTimeout(12000);
    await page.route("**/*", (r) => {
      const path = new URL(r.request().url()).pathname;
      if (path === "/")
        return r.fulfill({
          contentType: "text/html",
          body: '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><div id="app"></div>',
        });
      if (path === "/api/state")
        return r.fulfill({
          json: {
            uid: crypto.randomUUID(),
            role: "student",
            ready: true,
            ai: true,
            state: {
              entries: [],
              events: [],
              plan: {},
              notices: [],
              revision: 1,
              profile: {
                name: "Demo Student",
                email: "demo@example.org",
                college: "Example College",
                branch: "CSE",
                semester: 4,
                programme: "B.Tech",
                category: "Regular",
                scheme: "2024",
                register: "DEMO",
                admission: "2024-07-01",
                graduation: "2028-07-01",
              },
            },
          },
        });
      if (path === "/mark.svg" || path === "/hero.webp")
        return r.fulfill({ path: "public" + path });
      return r.abort();
    });
    await page.goto("https://nav.test/");
    await page.addStyleTag({
      content:
        css +
        "\n@font-face{font-family:'Inter Variable';font-weight:100 900;src:url(data:font/woff2;base64," +
        font +
        ")}",
    });
    await page.addScriptTag({ content: outputFiles[0].text });
    const nav = page.getByRole("navigation");
    await nav.waitFor();
    await page.evaluate(() => document.fonts.ready);
    for (const [width, height] of dimensions) {
      await page.setViewportSize({ width, height });
      const safe = device === "iPhone 14" ? 34 : 0;
      await page.evaluate(
        ([safe, landscape]) => {
          const shell = document.querySelector(".shell");
          shell.style.setProperty("--safe-bottom", safe + "px");
          shell.style.setProperty("--safe-side", landscape ? "44px" : "0px");
        },
        [safe, mobile && width > height],
      );
      for (const tab of [
        "Home",
        "Scan",
        "Certificates",
        "Explore",
        "Profile",
        "Scan",
      ]) {
        const button = nav.getByRole("button", { name: tab, exact: true });
        if (mobile) await button.tap();
        else await button.click();
        await nav
          .locator('[aria-current="page"][aria-label="' + tab + '"]')
          .waitFor();
        if (tab === "Scan") {
          await page
            .getByRole("heading", { name: "Scan certificate", exact: true })
            .waitFor();
          await page.locator(".drop").first().waitFor();
        }
        await page.waitForTimeout(300);
        const result = await nav.evaluate((el) => {
          const rect = (node) => node.getBoundingClientRect();
          const main = document.querySelector(".main");
          const buttons = [...el.querySelectorAll("button")];
          return {
            selected: el.querySelectorAll(".selected").length,
            current: el.querySelectorAll("[aria-current]").length,
            order: buttons.map((b) => b.getAttribute("aria-label")),
            top: rect(el.parentElement).top,
            gap: innerHeight - rect(el.parentElement).bottom,
            bottom: rect(main).bottom,
            scroll: main.scrollTop,
            body: document.documentElement.scrollWidth - innerWidth,
            items: buttons.map((b) => {
              const { width, height, left, top } = rect(b),
                icon = rect(b.querySelector("svg")),
                label = b.querySelector("span:last-child");
              const css = getComputedStyle(b);
              return {
                left,
                top,
                width,
                height,
                iconY: icon.top - top,
                center: icon.left + icon.width / 2 - left - width / 2,
                overflow: label.scrollWidth - label.clientWidth,
                gradient: css.backgroundImage,
                hit: b.contains(
                  document.elementFromPoint(left + width / 2, top + height / 2),
                ),
              };
            }),
          };
        });
        assert.equal(result.selected, 1);
        assert.equal(result.current, 1);
        assert.deepEqual(result.order, tabs);
        assert.ok(
          result.items.every((b) => b.hit && b.gradient === "none"),
          JSON.stringify(result.items),
        );
        assert.equal(result.scroll, 0);
        if (width <= 900) {
          assert.ok(result.body <= 1);
          assert.ok(result.gap >= safe + 9 && result.bottom <= result.top);
          const first = result.items[0];
          for (const b of result.items) {
            assert.ok(
              b.height >= 44 &&
                b.width >= 44 &&
                b.overflow <= 1 &&
                Math.abs(b.center) < 1 &&
                Math.abs(b.width - first.width) < 1 &&
                Math.abs(b.iconY - first.iconY) < 1,
              JSON.stringify({ device, width, b, first }),
            );
          }
          if (tab === "Scan" && width < 600)
            await page.screenshot({ path: "tmp/nav-" + width + ".png" });
          await page.locator(".main").evaluate((m) => {
            m.scrollTop = m.scrollHeight;
          });
          await page.waitForTimeout(80);
          const footer = await page.locator("footer").boundingBox();
          assert.ok(
            footer.y + footer.height <= result.top + 1,
            "footer under navigation",
          );
        }
      }
      console.log(
        device,
        width,
        height,
        "tabs, scanner, geometry and content clearance passed",
      );
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
