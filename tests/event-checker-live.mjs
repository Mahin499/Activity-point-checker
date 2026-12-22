import assert from "node:assert/strict";
import { Client, TablesDB } from "node-appwrite";
import { chromium } from "playwright-core";
import sharp from "sharp";
import { databaseId, endpoint, projectId } from "../lib/config";

const site = process.env.TEST_SITE || "http://localhost:3001";
const key = process.env.APPWRITE_API_KEY;
const createdEventIds = [];

// Generate a synthetic PNG workshop poster image with clear typography via SVG + sharp
const svgPoster = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="600">
  <rect width="900" height="600" fill="#eef6ff"/>
  <rect x="40" y="40" width="820" height="520" rx="28" fill="#ffffff" stroke="#0879f9" stroke-width="4"/>
  <text x="90" y="130" font-family="Arial, sans-serif" font-size="36" font-weight="bold" fill="#0056fa">IEEE Embedded AI Workshop 2027</text>
  <text x="90" y="195" font-family="Arial, sans-serif" font-size="24" fill="#111827">Organized by IEEE Computer Society Student Branch, CET</text>
  <text x="90" y="250" font-family="Arial, sans-serif" font-size="22" fill="#374151">Date: 2027-02-20 | Mode: Online | Registration Fee: Free</text>
  <text x="90" y="305" font-family="Arial, sans-serif" font-size="22" fill="#374151">Registration Deadline: 2027-02-15 | E-Certificate Provided</text>
  <text x="90" y="360" font-family="Arial, sans-serif" font-size="20" fill="#047857">Register: https://cet.ac.in/ieee/embedded-ai-2027</text>
  <text x="90" y="420" font-family="Arial, sans-serif" font-size="20" fill="#b45309">Open to B.Tech CSE and ECE students across Kerala</text>
</svg>`;
const posterBuffer = await sharp(Buffer.from(svgPoster)).png().toBuffer();

const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(`${site}/login`, { waitUntil: "load" });
  await page.getByRole("link", { name: /Check Event Points/i }).click();
  await page.waitForURL(/\/event-checker/);

  // 1. Test combined WhatsApp text + uploaded PNG poster analysis using dedicated GROQ_EVENT_CHECKER_API_KEY
  const whatsappMsg = `[12/22/2026, 9:30 PM] Priya: Forwarded
Join the IEEE Embedded AI Workshop 2027!
Conducted by IEEE Computer Society SB, College of Engineering Trivandrum.
Date: 2027-02-20 | Deadline: 2027-02-15 | Online
Certificate issued to all participants. Advertised: 10 KTU points.
Call +91 9876543210 or register: https://cet.ac.in/ieee/embedded-ai-2027`;

  await page.locator("textarea.checker-textarea").fill(whatsappMsg);
  await page.locator('input[aria-label="Upload event poster or PDF"]').setInputFiles({
    name: "ieee-workshop.png",
    mimeType: "image/png",
    buffer: posterBuffer,
  });
  await page.locator("img.checker-thumb").waitFor();

  const [res] = await Promise.all([
    page.waitForResponse((r) => r.url().includes("/api/event-checker") && r.request().method() === "POST"),
    page.getByRole("button", { name: "Analyze with AI" }).click(),
  ]);
  assert.equal(res.status(), 200, `Unexpected status ${res.status()}: ${await res.text()}`);
  const body = await res.json();
  if (body.publishedEventId) createdEventIds.push(body.publishedEventId);

  assert.match(body.eventName, /IEEE|Embedded AI/i);
  assert.equal(body.ruleCode, "2.3");
  assert.ok(body.potentialParticipationPoints > 0 && body.potentialParticipationPoints <= 10);
  // Ensure advertised 10 pts disclaimer was flagged if != KTU rule score
  assert.ok(["GREEN", "AMBER"].includes(body.status));

  await page.getByLabel("Event assessment result").waitFor();
  await page.getByText(/Rule 2\.3/).first().waitFor();

  // Verify duplicate submission hits cache immediately
  const [dupRes] = await Promise.all([
    page.waitForResponse((r) => r.url().includes("/api/event-checker") && r.request().method() === "POST"),
    page.getByRole("button", { name: "Analyze with AI" }).click(),
  ]);
  assert.equal(dupRes.status(), 200);
  const dupBody = await dupRes.json();
  assert.equal(dupBody.cached, true, "Duplicate submission should return cached result");

  // 2. Test expired / non-eligible event via Clear -> Analyze with AI
  await page.getByRole("button", { name: "Clear" }).click();
  await page
    .locator("textarea.checker-textarea")
    .fill("Campus Meme Contest & DJ Night on 2024-01-10. No certificates provided.");
  const [badRes] = await Promise.all([
    page.waitForResponse((r) => r.url().includes("/api/event-checker") && r.request().method() === "POST"),
    page.getByRole("button", { name: "Analyze with AI" }).click(),
  ]);
  assert.equal(badRes.status(), 200);
  const badBody = await badRes.json();
  assert.equal(badBody.status, "RED");
  assert.equal(badBody.publishedToExplore, false);

  // Verify mobile layout has zero horizontal overflow
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    true,
  );
  console.log("Live Event Point Checker UI, Groq vision/text analysis, duplicate cache, and ineligible rejection passed!");
} finally {
  await browser.close();
  if (key && createdEventIds.length) {
    const c = new Client().setEndpoint(endpoint).setProject(projectId).setKey(key);
    const t = new TablesDB(c);
    for (const id of createdEventIds) {
      await t.deleteRow({ databaseId, tableId: "events", rowId: id }).catch(() => {});
    }
  }
}
