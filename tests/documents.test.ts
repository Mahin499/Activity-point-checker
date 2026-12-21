import { jsPDF } from "jspdf";
import sharp from "sharp";
import test from "node:test";
import assert from "node:assert/strict";
import { readPdf } from "../lib/pdf";
import { extraction } from "../lib/extraction";
import { command, blank } from "../lib/model";
test("PDF.js reads native text and renders image pages for vision", async () => {
  const pdf = new jsPDF();
  pdf.text(
    "Certificate of participation in a workshop on web development, organized by a college and approved by the organizer.",
    10,
    20,
    { maxWidth: 160 },
  );
  pdf.addPage();
  pdf.addImage(
    await sharp({
      create: { width: 120, height: 100, channels: 3, background: "blue" },
    })
      .png()
      .toBuffer(),
    "PNG",
    10,
    20,
    90,
    80,
  );
  const output = await readPdf(Buffer.from(pdf.output("arraybuffer")), true);
  assert.match(output.text, /participation/);
  assert.equal(output.images.length, 1);
  assert.equal(
    (await sharp(Buffer.from(output.images[0], "base64")).metadata()).format,
    "jpeg",
  );
  for (let i = 0; i < 11; i++) pdf.addPage();
  await assert.rejects(readPdf(Buffer.from(pdf.output("arraybuffer")), false));
});
test("student cannot pass reviews and model cannot pass points or arbitrary rules", () => {
  const input = command.parse({
    action: "save",
    claim: {
      ...blank(1),
      title: "Entry",
      assessment: { issuerVerified: true },
      review: { decision: "Verified" },
      points: 40,
    },
  });
  assert.ok(
    input.action === "save" &&
      !("assessment" in input.claim) &&
      !("review" in input.claim) &&
      !("points" in input.claim),
  );
  const fields = {
    certificateTitle: "",
    issuer: "",
    outcome: "issued",
    scopeProof: "",
    concerns: "",
    working: 0,
    months: 0,
    years: 0,
    year: "",
    size: 0,
    score: 0,
    title: "",
    holder: "",
    organizer: "",
    date: "",
    end: "",
    issued: "",
    code: "2.5",
    level: "",
    result: "",
    rank: "",
    location: "",
    serial: "",
    identity: "",
    qr: "",
    hours: 0,
    days: 1,
    confidence: 0.9,
    evidence: "",
    missing: "",
    uncertain: false,
  };
  assert.ok(extraction.safeParse(fields).success);
  assert.ok(!extraction.safeParse({ ...fields, points: 100 }).success);
  assert.ok(!extraction.safeParse({ ...fields, code: "9.9" }).success);
});
