import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import sharp from "sharp";
const browser = await chromium.launch({
  channel: "chrome",
  headless: !process.env.INTERACTIVE_TEST,
});
mkdirSync("tmp", { recursive: true });
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  acceptDownloads: true,
});
page.setDefaultTimeout(40000);
page.setDefaultNavigationTimeout(120000);
const errors = [];
page.on("pageerror", (e) => {
  errors.push(e.name);
});
const button = (name) => page.getByRole("button", { name, exact: true });
const click = (name) => button(name).first().click();
const field = (name) => page.getByLabel(name, { exact: true });
const nav = (name) =>
  page.locator("nav").getByText(name, { exact: true }).click();
const noOverflow = async () => {
  await page.waitForTimeout(350);
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    "horizontal overflow",
  );
};
const download = async (label, path) => {
  const dl = page.waitForEvent("download");
  await click(label);
  await (await dl).saveAs(path);
};
try {
  await page.goto(process.env.TEST_SITE || "http://localhost:3001/");

  await page.getByText("Welcome back").first().waitFor();
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await noOverflow();
  }
  await click("Register");
  await field("Full name").waitFor();
  assert.equal(
    await page
      .getByText(
        /interests|hours available per week|admission year|apply asiet/i,
      )
      .count(),
    0,
  );
  await field("Password").waitFor();
  await page.setViewportSize({ width: 320, height: 760 });
  await noOverflow();
  await page.reload();
  await click("Sign in with OTP");
  await click("Use password");
  await field("Password").waitFor();
  await noOverflow();
  await click("Forgot password?");
  await page.getByText("Reset your password").first().waitFor();
  await noOverflow();
  await page.reload();
  assert.equal(errors.length, 0);
  console.log("Login, registration, recovery and 320–1440px layouts passed");
  if (process.env.INTERACTIVE_TEST) {
    console.log(
      "Sign in with a dedicated test account and finish profile setup in the open Chrome window.",
    );
    await page.locator(".hero").waitFor({ timeout: 600000 });
    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 860 });
      await noOverflow();
    }
    await click("Switch appearance");
    await page.waitForTimeout(500);
    await click("Switch appearance");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(500);
    await nav("Scan");
    await click("Enter manually");
    await field("Activity name").fill("Short-term internship");
    await field("Organizer / issuer").fill("Test office");
    await field("Activity / start date").fill("2026-02-05");
    await field("KTU activity category").selectOption("1.5");
    await field("Activity name").fill("Driving licence");

    await noOverflow();
    await click("Save activity");
    await page.getByRole("dialog").waitFor();
    assert.match(
      await page.getByRole("dialog").innerText(),
      /Additional Evidence Required/,
    );
    await click("Edit");
    await field("Activity name").fill("Driving licence updated");
    await click("Save changes");
    await click("Close");
    await page.reload();
    await page.getByText("Driving licence updated").waitFor();
    console.log("Create, edit, reload OK");
    await nav("Profile");
    await click("Reports");
    await download("Download PDF", "tmp/report.pdf");
    await download("Export CSV", "tmp/report.csv");
    assert.match(
      readFileSync("tmp/report.csv", "utf8"),
      /Driving licence updated/,
    );
    await noOverflow();
    console.log("Reports OK");
    await nav("Certificates");
    await field("Search").fill("driving");
    await page.getByText("Driving licence updated").click();
    page.once("dialog", (d) => d.accept());
    await click("Delete");
    await page.getByText(/No matching activities/).waitFor();
    await nav("Explore");
    await click("Opportunities");
    if (await button("Bookmark").count()) {
      await click("Bookmark");
      await field("Plan status").selectOption("Applied");
      await page.waitForFunction(
        () =>
          document.querySelector('select[aria-label="Plan status"]')?.value ===
          "Applied",
      );
    }
    await click("My plan");
    await noOverflow();
    await click("Rules");
    assert.equal(await page.locator("article").count(), 63);
    await nav("Scan");
    const upload = page.locator("input[type=file]");
    await upload.setInputFiles("tmp/report.pdf");
    await click("Continue without AI");
    await click("Read on device");
    await field("Evidence and notes").waitFor();
    assert.match(await field("Evidence and notes").inputValue(), /PointUp/);
    await noOverflow();
    console.log("PDF.js text OK");
    const image = await sharp(
      Buffer.from(
        '<svg width="1000" height="320" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="white"/><text x="70" y="120" font-size="48" font-family="Arial" fill="black">Certificate of Participation</text><text x="70" y="205" font-size="45" font-family="Arial" fill="black">Workshop on Data Science</text></svg>',
      ),
    )
      .png()
      .toBuffer();
    await upload.setInputFiles({
      name: "sample.png",
      mimeType: "image/png",
      buffer: image,
    });
    await page
      .getByText("sample.png", { exact: true })
      .first()
      .waitFor({ state: "attached" });
    await click("Continue without AI");
    await click("Read on device");
    await page.waitForFunction(
      () =>
        document
          .querySelector("textarea")
          ?.value.includes("Certificate of Participation"),
      null,
      { timeout: 65000 },
    );
    console.log("Tesseract image OCR OK");
    await page.locator(".scanning").waitFor({ state: "hidden" });
    await upload.setInputFiles({
      name: "sample-copy.png",
      mimeType: "image/png",
      buffer: image,
    });
    await page
      .getByText(/Duplicate Certificate/)
      .first()
      .waitFor();
    await field("Activity name").fill("OCR workshop");
    await click("Save activity");
    await page.getByRole("dialog").waitFor();
    await page.getByRole("button", { name: /report.pdf/ }).click();
    await page.locator(".preview img").waitFor();
    await noOverflow();
    console.log("Attachment save and PDF viewer OK");
    assert.equal(errors.length, 0);
    console.log("Browser checks passed");
  }
} finally {
  await browser.close();
}
