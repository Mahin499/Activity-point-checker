import { certificatePrompt, generate } from "../lib/groq";
import { assess, fillFromScans } from "../lib/assessment";
import { blank, initial } from "../lib/model";
import { calculateLedger, eligible } from "../lib/engine";
import sharp from "sharp";
import assert from "node:assert/strict";
import { extraction } from "../lib/extraction";
async function runCase(name: string, lines: string[]) {
  const svg = `<svg width="960" height="440" xmlns="http://www.w3.org/2000/svg">
    <rect width="100%" height="100%" fill="white"/>
    ${lines.map((l, i) => `<text x="60" y="${80 + i * 62}" font-size="${i === 0 ? 34 : 26}" font-family="Arial" fill="black">${l}</text>`).join("\n")}
  </svg>`;
  const b64 = (
    await sharp(Buffer.from(svg)).jpeg({ quality: 85 }).toBuffer()
  ).toString("base64");

  const data = extraction.parse(await generate(certificatePrompt(""), [b64]));
  assert.ok(
    data.serial.includes(name) &&
      data.code ===
        (name === "INTERN-42"
          ? "2.20"
          : name === "TEST-123"
            ? "2.5"
            : "3.15") &&
      data.code &&
      data.title &&
      data.organizer &&
      data.holder &&
      data.date,
  );
  if (name === "INTERN-42") {
    const docs = [
      { ...data, references: [], authority: "unconfirmed" as const },
    ];
    const base = blank(5);
    base.files = [
      {
        id: crypto.randomUUID(),
        hash: "a".repeat(64),
        name: "test.jpg",
        type: "image/jpeg",
      },
    ];
    const e = assess(fillFromScans(base, docs, []), docs, []);
    const row = calculateLedger(
      {
        ...initial,
        name: "Test Student",
        admission: "2024-01-01",
        graduation: "2028-06-01",
      },
      [e],
    ).rows[0];
    assert.equal(row.status, eligible, row.reason);
    assert.equal(row.points, 10);
    assert.equal(row.remaining, 0);
  }
  console.log(
    "Groq vision passed for synthetic certificate, KTU category",
    data.code,
  );
}
async function main() {
  await runCase("INTERN-42", [
    "Certificate of Internship",
    "Test Student completed a 14 day internship",
    "Software Development Internship",
    "Host and issuer: Test Software Labs",
    "2026-03-01 to 2026-03-14",
    "Issued 2026-03-15  Certificate ID: INTERN-42",
  ]);
  if (process.env.INTERNSHIP_ONLY) return;
  await new Promise((resolve) => setTimeout(resolve, 61000));
  await runCase("TEST-123", [
    "Certificate of Participation",
    "Awarded to Test Student",
    "Workshop on Data Science",
    "Organized by IIT Madras on 2026-03-15",
    "Certificate ID: TEST-123",
  ]);
  // Respect per-minute model quotas between independent real requests.
  await new Promise((resolve) => setTimeout(resolve, 61000));
  await runCase("SIH-2026-445", [
    "Certificate of Achievement",
    "This certifies that Test Student won Second Prize",
    "Smart India National Hackathon 2026",
    "Organized by AICTE, New Delhi · 2026-09-10 to 2026-09-11",
    "Cert No: SIH-2026-445 · Duration: 2 days (36 hours)",
  ]);
}

main().catch((e) => {
  console.error(
    "Recognition test failed",
    e.name,
    e.status,
    e.issues?.map((x: { path: string[] }) => x.path),
  );
  process.exitCode = 1;
});
