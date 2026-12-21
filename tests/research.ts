import { classify } from "../lib/classifier";
import { scanFlow } from "./scan-flow";
import { mkdirSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import sharp from "sharp";
import { generate, certificatePrompt } from "../lib/groq";
import { extraction, scanResult } from "../lib/extraction";
import { publicEvent, researchEvent, eventDigest } from "../lib/event-search";
import { assess, fillFromScans } from "../lib/assessment";
import { initial, blank, command } from "../lib/model";
import { calculateLedger, eligible } from "../lib/engine";

// Synthetic test data. Only the public event is real. No account or student record is created.
async function run() {
  const profile = {
    ...initial,
    name: "Test Learner",
    register: "TESTKTU5555",
    admission: "2024-01-01",
    graduation: "2028-06-30",
  };
  const lines = [
    "Certificate of Achievement",
    "Test Learner won Second Prize",
    "Smart India Hackathon 2024 Grand Finale",
    "Organized and issued by Ministry of Education",
    "11 December 2024 to 12 December 2024",
    "Issued 13 December 2024. ID: TEST-454",
    "Synthetic test document",
  ];
  const svg =
    '<svg width="1280" height="590" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="white"/>' +
    lines
      .map(
        (l, i) =>
          '<text x="60" y="' +
          (70 + i * 73) +
          '" font-size="37" font-family="Arial">' +
          l +
          "</text>",
      )
      .join("") +
    "</svg>";
  const bytes = await sharp(Buffer.from(svg)).jpeg().toBuffer();
  const a = extraction.parse(
    await generate(certificatePrompt(""), [bytes.toString("base64")]),
  );
  const classified = await classify(a, (e) => researchEvent(e, profile));
  assert.equal(classified.code, "3.15");
  const event = publicEvent(a, profile);
  assert.ok(event, "Public details were withheld");
  assert.doesNotMatch(JSON.stringify(event), /test|learner|454|5555/i);
  const research = classified.research;
  assert.ok(research);
  console.log(
    "Search executed",
    research.searched,
    "level",
    research.level || "unconfirmed",
    research.reason,
    research.sources.map((x) => x.url),
  );
  assert.ok(
    research.searched &&
      research.sources.length &&
      research.level === "National",
  );
  const docs = [
    scanResult.parse({
      ...classified,
      level: research.level,
      research,
      references: [],
      authority: "unconfirmed",
    }),
  ];
  const base = blank(1);
  base.files = [
    {
      id: crypto.randomUUID(),
      type: "image/jpeg",
      hash: "a".repeat(64),
      name: "test.jpg",
    },
  ];
  const cmd = command.parse({
    action: "save",
    claim: fillFromScans(base, docs, []),
  });
  assert.equal(cmd.action, "save");
  const checked = assess(cmd.claim, docs, []);
  const ledger = calculateLedger(profile, [checked]);
  const row = ledger.rows[0];
  console.log(
    row.status,
    row.points,
    "points, category remaining",
    row.remaining,
  );
  assert.equal(row.status, eligible, row.reason);
  assert.equal(row.points, 35);
  assert.equal(row.remaining, 5);
  assert.equal(row.group, 3);
  mkdirSync("tmp", { recursive: true });
  writeFileSync(
    "tmp/public-research.json",
    JSON.stringify({ event_key: eventDigest(a, profile), evidence: research }),
  );
  await scanFlow(profile, docs[0], bytes, eventDigest(a, profile)!);
}
run().catch((e) => {
  console.error(
    "Research integration failed",
    e.name,
    e.status,
    e.headers?.get("retry-after"),
    e.issues?.map((x: { path: string[] }) => x.path),
    e.name === "AssertionError" ? e.message : "",
  );
  process.exitCode = 1;
});
