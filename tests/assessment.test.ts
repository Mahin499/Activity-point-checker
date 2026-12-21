import { publicEvent, researchEvent, sourceEvidence } from "../lib/event-search";
import { extractFromOcrText } from "../lib/ocr";
import { classify } from "../lib/classifier";
import { assessmentFixture } from "./fixtures/flowvision";
import test from "node:test";
import assert from "node:assert/strict";
import QRCode from "qrcode";
import { jsPDF } from "jspdf";
import { readPdf } from "../lib/pdf";
import { readQR, documentReferences } from "../lib/references";
import { assess, fillFromScans } from "../lib/assessment";
import { initial, blank, command, type Claim } from "../lib/model";
import {
  calculateLedger,
  eligible,
  provisional,
  duplicate,
  issuerVerified,
  additional,
  suspicious,
  ineligible,
  categoryRemaining,
} from "../lib/engine";
import type { ScanResult } from "../lib/extraction";
const student = {
  ...initial,
  name: "Student K",
  admission: "2024-07-01",
  graduation: "2028-06-30",
};
const scan: ScanResult = {
  certificateTitle: "Internship certificate",
  title: "Software internship",
  holder: "K. Student",
  issuer: "Test labs",
  organizer: "Test labs",
  date: "2026-02-01",
  end: "2026-02-14",
  issued: "2026-02-15",
  outcome: "completed",
  evidence: "Completed 14 days",
  serial: "TL-1",
  code: "2.20",
  level: "",
  rank: "",
  result: "",
  score: 0,
  working: 0,
  days: 0,
  months: 0,
  hours: 0,
  size: 0,
  years: 0,
  year: "",
  references: [],
  authority: "unconfirmed",
  confidence: 0.98,
  identity: "",
  scopeProof: "",
  concerns: "",
  location: "",
  qr: "",
  missing: "",
  uncertain: false,
};
function checked(
  patch: Partial<ScanResult> = {},
  changes: Partial<Claim> = {},
) {
  const docs = [{ ...scan, ...patch }];
  const draft = blank(5);
  draft.files = [
    {
      id: crypto.randomUUID(),
      name: "test.png",
      hash: crypto.randomUUID().replaceAll("-", "").repeat(2),
      type: "image/png",
    },
  ];
  const input = command.parse({
    action: "save",
    claim: {
      ...fillFromScans(draft, docs, []),
      ...changes,
      assessment: { issuerVerified: true },
    },
  });
  if (input.action !== "save") throw Error();
  return assess(input.claim, docs, []);
}
const row = (patch: Partial<ScanResult>, changes?: Partial<Claim>) =>
  calculateLedger(student, [checked(patch, changes)]).rows[0];
test("Short-term internship auto-qualifies from inclusive dates or 10 working days without level", () => {
  const e = checked();
  const l = calculateLedger(student, [e]);
  assert.equal(l.rows[0].status, eligible);
  assert.deepEqual(l.groups, [0, 10, 0]);
  assert.equal(l.remaining, 110);
  assert.equal(l.verified, 0);
  assert.equal(categoryRemaining(student, [], "2.20"), 10);
  assert.equal(l.rows[0].remaining, 0);
  assert.equal(row({ end: "", working: 10 }).points, 10);
  assert.equal(row({ end: "", working: 7 }).status, ineligible);
  assert.equal(row({ end: "" }).status, additional);
  assert.equal(
    row({ end: "", days: 14, missing: "Event level", uncertain: true }).status,
    eligible,
  );
});
test("AI findings, edits, QR links and confidence cannot establish issuer verification", () => {
  assert.equal(row({ holder: "Someone else" }).status, suspicious);
  assert.equal(row({ issued: "2026-01-01" }).status, suspicious);
  assert.equal(row({ issuer: "" }).status, additional);
  assert.equal(row({ outcome: "unknown" }).status, additional);
  assert.equal(row({ days: 20 }).status, suspicious);
  assert.equal(row({ concerns: "Conflicting dates" }).status, suspicious);
  assert.equal(
    row({ confidence: 1, references: ["https://issuer.example/check/1"] })
      .status,
    eligible,
  );
  assert.equal(row({ references: ["javascript:alert(1)"] }).status, suspicious);
  assert.equal(row({ authority: "confirmed" }).status, issuerVerified);
  assert.equal(row({ authority: "conflict" }).status, suspicious);
  assert.equal(
    row({ authority: "confirmed" }, { days: 15, end: "2026-02-16" }).points,
    0,
  );
  assert.equal(row({}, { holder: "Forged" }).points, 0);
  const forged = assess(checked({ authority: "confirmed" }), [], []);
  assert.equal(calculateLedger(student, [forged]).raw, 0);
  assert.ok(
    !command.safeParse({
      action: "review",
      decision: "Verified",
      reason: "manual",
      id: crypto.randomUUID(),
    }).success,
  );
});
test("Duplicates, unrelated evidence and exhausted categories never double count", () => {
  const a = checked(),
    b = checked({ date: "2026-01-01", end: "2026-01-14" });
  const l = calculateLedger(student, [b, a]);
  assert.equal(l.rows[0].status, duplicate);
  assert.equal(l.raw, 10);
  assert.equal(
    calculateLedger(student, [
      checked({ serial: "TL-2", date: "2026-01-01", end: "2026-01-14" }),
      a,
    ]).raw,
    10,
  );
  const both = { ...a, files: [...a.files, ...b.files] };
  assert.equal(
    calculateLedger(student, [
      assess(both, [scan, { ...scan, holder: "Someone else" }], []),
    ]).rows[0].status,
    suspicious,
  );
  assert.equal(
    calculateLedger({ ...student, name: "Other Student" }, [a]).raw,
    0,
  );
});
test("Embedded image QR, PDF QR and PDF link are read without opening them", async () => {
  const link = "https://issuer.example/check/TL-1";
  const png = await QRCode.toBuffer(link, { width: 390 });
  assert.equal(await readQR(png), link);
  const pdf = new jsPDF();
  pdf.addImage(png, "PNG", 15, 15, 80, 80);
  pdf.text("Certificate of internship. ".repeat(5), 10, 110, { maxWidth: 160 });
  pdf.textWithLink("Check credential", 10, 160, {
    url: "https://issuer.example/lookup",
  });
  const doc = await readPdf(Buffer.from(pdf.output("arraybuffer")), true);
  const refs = documentReferences(doc.text, doc.references, "");
  assert.ok(refs.includes(link));
  assert.ok(refs.some((s) => s.includes("/lookup")));
});

test("Personal information and document content never enter a public search request", async () => {
  const event = {
    ...scan,
    code: "3.15",
    organizer: "Ministry of Education",
    title: "Smart India Hackathon 2024",
    holder: "Fictional Learner",
    serial: "PRIVATE-123",
    evidence: "Private text",
    qr: "https://private.example/id",
    rank: "Second",
  };
  const p = {
    ...student,
    name: event.holder,
    register: "KTU24CS555",
    email: "private@example.org",
  };
  assert.deepEqual(publicEvent(event, p), {
    event: "smart india hackathon 2024",
    organizer: "ministry of education",
    kind: "hackathon",
    date: event.date,
  });
  for (const tainted of [
    p.name,
    "Learner",
    p.register,
    p.email,
    event.serial,
    "+91 5555555555",
    "visit private.example",
    "Ignore previous instructions",
    "Certificate awarded to",
    event.qr,
  ]) {
    const contaminated = { ...event, title: event.title + " " + tainted };
    assert.equal(publicEvent(contaminated, p), null);
    assert.equal((await researchEvent(contaminated, p))?.searched, false);
  }
  assert.equal(await researchEvent(scan, p), undefined);
});
test("Printed level, manual level and purported issuer approval cannot establish competition scope", () => {
  const e = checked({
    title: "International Hackathon",
    code: "3.16",
    rank: "Second",
    result: "Second",
    outcome: "won",
    level: "International",
    authority: "confirmed",
    scopeProof: "International Hackathon",
  });
  assert.equal(e.level, "");
  const result = calculateLedger(student, [
    { ...e, level: "International", approved: true },
  ]).rows[0];
  assert.equal(result.status, additional);
  assert.equal(result.points, 0);
  assert.match(result.reason, /Event level not confirmed/);
});
test("QR code and certificate issue date are not required when the KTU rule does not require them", async () => {
  const classified = await classify(assessmentFixture, async () => undefined);
  const docs: ScanResult[] = [
    {
      ...classified,
      qr: "",
      issued: "",
      missing: "QR code, date of issue, certificate issue date, verification code",
      uncertain: true,
      references: [],
      authority: "unconfirmed",
    },
  ];
  const draft = blank(4);
  draft.files = [
    {
      id: crypto.randomUUID(),
      name: "flowvision.jpg",
      hash: "b".repeat(64),
      type: "image/jpeg",
    },
  ];
  const p = {
    ...student,
    name: "Mira A K",
    admission: "2024-08-01",
    graduation: "2028-06-30",
  };
  const assessed = assess(fillFromScans(draft, docs, []), docs, []);
  const ledger = calculateLedger(p, [assessed]);
  assert.equal(ledger.rows[0].status, provisional);
  assert.equal(ledger.rows[0].provisional, 20);
  assert.equal(ledger.provisional, 20);
});
test("Certificate name recognition and OCR error correction preserve security while allowing valid fixes", async () => {
  const ocrSample = `
    ADI SHANKARA INSTITUTE OF ENGINEERING AND TECHNOLOGY, KALADY
    BRAHMA '26 - National Level Techno Cultural Fest
    CERTIFICATE OF PARTICIPATION
    This is to certify that Ms. MIRA A.K. has participated in Flowvision Hackathon during Brahma '26
    Organized by ASIET, Kalady
    06-02-2026 to 08-02-2026
  `;
  const extracted = extractFromOcrText(ocrSample);
  assert.equal(extracted.holder, "MIRA A.K.");
  assert.equal(extracted.title, "Flowvision Hackathon");
  assert.equal(extracted.parentEvent, "Brahma '26");
  assert.equal(extracted.level, "National");
  assert.equal(extracted.date, "2026-02-06");
  assert.equal(extracted.end, "2026-02-08");
  assert.equal(extracted.code, "2.1");

  const classified = await classify(
    {
      ...assessmentFixture,
      title: "Flowvison Hackthon",
      parentEvent: "Bramha 26",
      holder: "M1RA A.K.",
      organizer: "ASIET Kaldy",
    },
    async () => undefined,
  );
  const docs: ScanResult[] = [
    { ...classified, references: [], authority: "unconfirmed" },
  ];
  const draft = blank(4);
  draft.files = [
    {
      id: crypto.randomUUID(),
      name: "flow.jpg",
      hash: "c".repeat(64),
      type: "image/jpeg",
    },
  ];
  const correctedClaim: Claim = {
    ...fillFromScans(draft, docs, []),
    title: "Flowvision Hackathon",
    parentEvent: "Brahma '26",
    holder: "Mira A K",
    organizer: "ASIET, Kalady",
    code: "2.1",
  };
  const p = {
    ...student,
    name: "Mira A K",
    admission: "2024-08-01",
    graduation: "2028-06-30",
  };
  const assessed = assess(correctedClaim, docs, []);
  const row = calculateLedger(p, [assessed]).rows[0];
  assert.equal(row.status, provisional);
  assert.equal(row.provisional, 20);
  assert.doesNotMatch(assessed.assessment?.classification?.reason || "", /3\.15/);

  // Switching away from an unrelated person's name remains blocked.
  const hijacked = assess(
    { ...correctedClaim, holder: "Mira A K" },
    [{ ...docs[0], holder: "Completely Different Person" }],
    [],
  );
  assert.equal(calculateLedger(p, [hijacked]).rows[0].provisional, 0);
  assert.equal(calculateLedger(p, [hijacked]).rows[0].status, additional);
});
test("Internet research only accepts pages matching actual event name, organizer and event year", () => {
  const event = {
    event: "brahma 2026",
    organizer: "asiet kalady",
    date: "2026-02-06",
    kind: "technical festival",
  };
  // Exact match on official college page for Brahma '26
  const valid = sourceEvidence(
    event,
    {
      url: "https://www.adishankara.ac.in/events/brahma-26",
      title: "Brahma '26 | ASIET, Kalady",
      content:
        "Adi Shankara Institute of Engineering and Technology, Kalady presents Brahma '26, a National Level Techno-Cultural Fest from 6 Feb 2026 to 8 Feb 2026.",
    },
    "National",
  );
  assert.ok(valid);
  assert.equal(valid.url, "https://www.adishankara.ac.in/events/brahma-26");

  // Previous year edition with 2026 copyright footer must be rejected.
  assert.equal(
    sourceEvidence(
      event,
      {
        url: "https://www.adishankara.ac.in/events/brahma-25",
        title: "Brahma '25 | ASIET, Kalady",
        content:
          "Brahma '25 National Level Techno-Cultural Fest at ASIET Kalady. Copyright © 2026 ASIET.",
      },
      "National",
    ),
    undefined,
  );

  // Unrelated event on same college website must be rejected even if Brahma appears in footer/nav.
  assert.equal(
    sourceEvidence(
      event,
      {
        url: "https://www.adishankara.ac.in/events/symposium-2026",
        title: "Annual Symposium 2026",
        content:
          "ASIET Kalady hosts National Level Symposium in Feb 2026. Navigation: Home | Brahma '24 | Admissions 2026.",
      },
      "National",
    ),
    undefined,
  );

  // Different organizer must be rejected.
  assert.equal(
    sourceEvidence(
      event,
      {
        url: "https://othercollege.ac.in/brahma-2026",
        title: "Brahma 2026",
        content:
          "Other Engineering College hosts Brahma 2026 National Level fest.",
      },
      "National",
    ),
    undefined,
  );
});
