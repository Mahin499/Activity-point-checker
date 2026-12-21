import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { ktuProof } from "../lib/research";
import { predict, classify } from "../lib/classifier";
import { publicEvent } from "../lib/event-search";
import { blank, initial } from "../lib/model";
import { assessmentFixture } from "./fixtures/flowvision";
import type { Extracted } from "../lib/extraction";
import { scanResult } from "../lib/extraction";
import { assess, fillFromScans } from "../lib/assessment";
import {
  calculateLedger,
  provisional,
  eligible,
  duplicate,
  ineligible,
} from "../lib/engine";
import { dataset } from "../scripts/rule-dataset";
import evaluation from "../ml/evaluation.json";

const profile = {
  ...initial,
  name: "Mira A K",
  register: "DEMO0001",
  admission: "2024-08-15",
  graduation: "2028-06-01",
};
async function entry(fields: Partial<Extracted> = {}, id = "demo") {
  const a = await classify(
    { ...assessmentFixture, ...fields },
    async () => undefined,
  );
  const docs = [
    scanResult.parse({ ...a, authority: "unconfirmed", references: [] }),
  ];
  const draft = blank(4);
  draft.files = [
    {
      id: crypto.randomUUID(),
      type: "image/jpeg",
      hash: id,
      name: "example.jpg",
    },
  ];
  return assess(fillFromScans(draft, docs, []), docs, []);
}
test("Held-out texts across all 63 categories reproduce sklearn top-1 and top-3 with TypeScript weights", () => {
  const cases = readFileSync("ml/test.psv", "utf8")
    .trim()
    .split(/\r?\n/)
    .slice(1);
  const rows = cases.map((s) => {
    const [label, text] = s.split("|");
    return {
      label,
      top: predict(text)
        .slice(0, 3)
        .map((x) => x.code),
    };
  });
  assert.equal(new Set(rows.map((r) => r.label)).size, 63);
  assert.equal(
    rows.filter((r) => r.label === r.top[0]).length,
    evaluation.top1,
  );
  assert.equal(
    rows.filter((r) => r.top.includes(r.label)).length,
    evaluation.top3,
  );
  assert.deepEqual(
    rows.filter((r) => r.label !== r.top[0]).map((r) => r.label),
    evaluation.errors.map((r) => r.expected),
  );
  assert.equal(dataset.length, 63);
  assert.deepEqual(JSON.parse(readFileSync("ml/rules.json", "utf8")), dataset);
});
test("Flowvision participation uses parent festival and explicit scope without web, QR or approval", async () => {
  const a = await entry();
  const ledger = calculateLedger(profile, [a]);
  const row = ledger.rows[0];
  assert.equal(a.title, "Flowvision Hackathon");
  assert.equal(a.assessment?.parentEvent, "Brahma '26");
  assert.equal(a.organizer, "ASIET, Kalady");
  assert.equal(a.outcome, "participated");
  assert.equal(a.assessment?.classification?.reported, "National");
  assert.equal(a.assessment?.levelConfirmed, false);
  assert.equal(a.code, "2.1");
  assert.equal(row.group, 2);
  assert.equal(row.status, provisional);
  assert.equal(row.provisional, 20);
  assert.equal(row.potential, 20);
  assert.equal(row.points, 0);
  assert.equal(ledger.raw, 0);
  assert.equal(ledger.verified, 0);
  assert.equal(ledger.progress, 0);
  assert.equal(ledger.provisional, 20);
  assert.deepEqual(ledger.provisionalGroups, [0, 20, 0]);
  assert.equal(ledger.estimatedProgress, 20);
  assert.equal(ledger.estimatedRemaining, 100);
  assert.match(row.reason, /Provisional/);
  assert.match(row.reason, /KTU/);
  assert.doesNotMatch(a.assessment?.classification?.reason || "", /3\.15/);
  assert.match(a.assessment?.classification?.reason || "", /Rule 2\.1/);
  assert.ok(!ktuProof("KTU affiliated college"));
  assert.equal(
    publicEvent(
      { ...assessmentFixture, title: "Brahma ’26", code: "2.1" },
      profile,
    )?.event,
    "brahma 2026",
  );
  assert.equal(
    publicEvent(
      { ...assessmentFixture, title: "Brahma 26", code: "2.1" },
      profile,
    )?.event,
    "brahma 2026",
  );
});
test("Provisional category caps and duplicate prevention preserve limits across entries", async () => {
  const first = await entry({}, "prov-1");
  const dupSameEvent = await entry(
    { title: "Flowvision Hackathon", date: "2026-02-06" },
    "prov-dup",
  );
  const dupLedger = calculateLedger(profile, [dupSameEvent, first]);
  assert.equal(dupLedger.provisional, 20);
  assert.equal(dupLedger.rows[0].status, duplicate);
  assert.equal(dupLedger.rows[0].provisional, 0);

  const second = await entry(
    {
      title: "Robo Race",
      parentEvent: "TechFest '26",
      organizer: "CET, Trivandrum",
      date: "2026-03-10",
      end: "2026-03-12",
      scopeProof: "International level technical festival",
      evidence: "Participated in Robo Race during TechFest '26",
    },
    "prov-2",
  );
  const capped = calculateLedger(profile, [first, second]);
  assert.equal(capped.provisional, 40);
  assert.deepEqual(capped.provisionalGroups, [0, 40, 0]);
  assert.equal(capped.estimatedProgress, 40);
  const third = await entry(
    {
      title: "Code Sprint",
      parentEvent: "Ignite '26",
      organizer: "TKM College",
      date: "2026-04-01",
      end: "2026-04-02",
      scopeProof: "State level technical festival",
      evidence: "Participated in Code Sprint",
    },
    "prov-3",
  );
  const overflow = calculateLedger(profile, [first, second, third]);
  assert.equal(overflow.provisional, 40);
  assert.equal(overflow.rows[2].status, ineligible);
  assert.equal(overflow.rows[2].provisional, 0);

  // Eligible activity using 30 pts leaves only 10 provisional pts for Flowvision (not 20).
  const intlEligible = await entry(
    {
      approvalProof: "KTU approved all technical events of the festival",
      title: "Global Robo",
      parentEvent: "TechFest '26",
      organizer: "CET, Trivandrum",
      date: "2026-03-10",
      end: "2026-03-12",
      scopeProof: "International level technical festival",
      evidence: "Participated in Global Robo during TechFest '26",
    },
    "elig-intl",
  );
  const mixed = calculateLedger(profile, [intlEligible, first]);
  assert.equal(mixed.raw, 30);
  assert.equal(mixed.provisional, 10);
  assert.equal(mixed.estimatedProgress, 40);

  // Provisional points automatically convert to eligible when KTU approval is established.
  const upgraded = await entry(
    { approvalProof: "KTU approved all technical events of the festival" },
    "prov-1",
  );
  const converted = calculateLedger(profile, [upgraded]);
  assert.equal(converted.rows[0].status, eligible);
  assert.equal(converted.rows[0].points, 20);
  assert.equal(converted.rows[0].provisional, 0);
  assert.equal(converted.raw, 20);
  assert.equal(converted.provisional, 0);
  assert.equal(converted.progress, 20);
});
test("Approved fest participation and winning share a cap and duplicate claims never stack", async () => {
  const approvalProof = "KTU approved all technical events of the festival";
  const a = await entry({ approvalProof });
  const b = await entry(
    {
      approvalProof,
      title: "Drone race",
      outcome: "won",
      rank: "First",
      scopeProof: "State level technical festival",
      evidence: "First place",
    },
    "second",
  );
  assert.equal(b.code, "2.2");
  const l = calculateLedger(profile, [a, b]);
  assert.equal(l.rows[0].status, eligible);
  assert.equal(l.groups[1], 40);
  assert.equal(calculateLedger(profile, [a, a]).rows[0].status, duplicate);
  const c = await entry({ title: "Another competition" }, "third");
  assert.equal(calculateLedger(profile, [a, b, c]).rows[2].potential, 0);
  assert.equal(calculateLedger({ ...profile, name: "Mira A L" }, [a]).raw, 0);
  assert.equal(
    calculateLedger(profile, [
      await entry({ approvalProof: "KTU approved the parent festival" }),
    ]).raw,
    0,
  );
});
const independent = {
  parentEvent: "",
  parentType: "",
  levelTarget: "activity",
  evidence: "Participation",
  scopeProof: "National level competition",
} as const;
test("Society organizer, parent fest, national prize and international participation are independent", async () => {
  for (const [outcome, code] of [
    ["participated", "2.3"],
    ["won", "2.4"],
  ] as const) {
    const a = await entry({
      ...independent,
      title: "Circuit challenge",
      organizer: "IEEE",
      outcome,
      rank: outcome === "won" ? "Second" : "",
    });
    assert.equal(a.code, code);
    assert.equal(
      calculateLedger(profile, [a]).raw,
      outcome === "won" ? 25 : 15,
    );
  }
  const national = {
    ...independent,
    title: "Smart India Hackathon",
    organizer: "Ministry of Education",
  };
  assert.notEqual((await entry(national)).code, "3.15");
  const win = await entry({ ...national, outcome: "won", rank: "Second" });
  assert.equal(win.code, "3.15");
  assert.equal(calculateLedger(profile, [win]).raw, 35);
  const earth = await entry({
    ...independent,
    title: "Space Apps Challenge",
    organizer: "NASA",
    scopeProof: "International level competition",
  });
  assert.equal(earth.code, "3.16");
  assert.equal(calculateLedger(profile, [earth]).raw, 30);
  const arts = await entry({
    ...independent,
    code: "2.1",
    title: "Zonal arts competition",
    evidence: "Attended the zonal arts competition as a participant",
    scopeProof: "Zonal level arts festival",
  });
  assert.equal(arts.code, "1.1");
});

test("Additional approval must cover the named sub-event or all events of that edition", async () => {
  const original = await classify(assessmentFixture, async () => undefined);
  const scan = scanResult.parse({
    ...original,
    references: [],
    authority: "unconfirmed",
  });
  const notice = {
    ...scan,
    title: original.parentEvent!,
    holder: "",
    parentEvent: "",
    outcome: "unknown" as const,
    issuer: "KTU",
    approvalProof: "KTU approved all technical competitions of this festival.",
  };
  const base = blank(4);
  base.files = [scan, notice].map((_, i) => ({
    id: crypto.randomUUID(),
    hash: String(i).repeat(64),
    type: "image/jpeg",
    name: "doc.jpg",
  }));
  const process = (proof: typeof notice) => {
    const docs = [scan, proof];
    return calculateLedger(profile, [
      assess(fillFromScans(base, docs, []), docs, []),
    ]).raw;
  };
  assert.equal(process(notice), 20);
  assert.equal(process({ ...notice, title: "Another festival 2026" }), 0);
  assert.equal(
    process({ ...notice, approvalProof: "KTU approved opening ceremony" }),
    0,
  );
});
test("Alternative duration tier replaces an ineligible provisional long internship", async () => {
  const a = await entry({
    ...independent,
    code: "3.3",
    title: "Internship",
    outcome: "completed",
    evidence: "Completed internship for 14 days",
    scopeProof: "",
    days: 14,
    end: "2026-02-19",
  });
  assert.equal(a.code, "2.20");
  assert.equal(calculateLedger(profile, [a]).raw, 10);
});
test("Level inference, brochure-on-upgrade rule, techno-cultural disambiguation, and IV Group III", async () => {
  // Organizer scope inference: IEEE Kerala Section -> State (10 provisional pts), IEEE SB -> College (2 provisional pts).
  const keralaIeee = await entry({
    ...independent,
    code: "",
    title: "Embedded Systems Bootcamp",
    organizer: "IEEE Kerala Section",
    issuer: "IEEE Kerala Section",
    outcome: "participated",
    evidence: "Participated in Embedded Systems Bootcamp conducted by IEEE Kerala Section.",
    scopeProof: "",
  });
  assert.equal(keralaIeee.code, "2.3");
  assert.equal(keralaIeee.level, "State");
  const keralaRow = calculateLedger(profile, [keralaIeee]).rows[0];
  assert.equal(keralaRow.raw, 10);
  assert.equal(keralaRow.provisional, 10);

  const sbIeee = await entry({
    ...independent,
    code: "",
    title: "Circuit Design Workshop",
    organizer: "IEEE SB ASIET",
    issuer: "IEEE SB ASIET",
    outcome: "participated",
    evidence: "Participated in Circuit Design Competition conducted by IEEE SB ASIET.",
    scopeProof: "",
  });
  assert.equal(sbIeee.code, "2.3");
  assert.equal(sbIeee.level, "College");
  const sbRow = calculateLedger(profile, [sbIeee]).rows[0];
  assert.equal(sbRow.provisional, 2);

  // Raising level higher than stated/inferred requires a brochure while keeping Estimated Points populated.
  const upgradedRow = calculateLedger(profile, [{ ...sbIeee, level: "National" }]).rows[0];
  assert.equal(upgradedRow.raw, 15);
  assert.match(upgradedRow.reason, /announcement or brochure/i);

  // Techno-Cultural fest disambiguation: Paintball -> Rule 1.1; non-SIH Hackathon -> Rule 2.1; SIH Winner -> Rule 3.15.
  const paintball = await entry({
    ...independent,
    code: "",
    title: "Paintball",
    parentEvent: "Brahma '26 Techno-Cultural Fest",
    parentType: "technical festival",
    organizer: "ASIET",
    issuer: "ASIET",
    outcome: "participated",
    evidence: "Participated in Paintball at Brahma '26 Techno-Cultural Fest.",
    scopeProof: "",
  });
  assert.equal(paintball.code, "1.1");
  assert.equal(paintball.level, "College");
  assert.equal(calculateLedger(profile, [paintball]).rows[0].provisional, 1);

  const festHack = await entry({
    ...independent,
    code: "",
    title: "Hackathon Winner",
    parentEvent: "Brahma '26 Techno-Cultural Fest",
    parentType: "technical festival",
    organizer: "ASIET",
    issuer: "ASIET",
    outcome: "won",
    rank: "First",
    evidence: "Won first prize in Hackathon at Brahma '26 Techno-Cultural Fest.",
    scopeProof: "",
  });
  assert.equal(festHack.code, "2.2");

  const sihWin = await entry({
    ...independent,
    code: "",
    title: "Smart India Hackathon",
    organizer: "AICTE & Ministry of Education",
    issuer: "Government of India",
    outcome: "won",
    rank: "First",
    evidence: "First prize winner at Smart India Hackathon National Finals.",
    scopeProof: "National level",
  });
  assert.equal(sihWin.code, "3.15");

  // Industrial Visit (Rule 3.1) is Group III (5 points) under both standard KTU and ASIET guidelines.
  const s5Profile = { ...profile, semester: 5, college: "ASIET, Kalady" };
  const iv = {
    ...blank(5),
    code: "3.1",
    title: "Industrial Visit",
    organizer: "ASIET",
    issuer: "ASIET",
    holder: profile.name,
    date: "2026-01-10",
    result: "Visit",
    days: 3,
    working: 2,
    size: 4,
    proof: true,
    approved: true,
    files: [
      {
        id: crypto.randomUUID(),
        name: "iv.jpg",
        hash: "9".repeat(64),
        type: "image/jpeg" as const,
      },
    ],
    assessment: {
      version: 5 as const,
      missing: [],
      flags: [],
      issuerVerified: false,
      referenceNote: "",
      levelConfirmed: false,
    },
  };
  const ivRow = calculateLedger(s5Profile, [iv]).rows[0];
  assert.equal(ivRow.group, 3);
  assert.equal(ivRow.points, 5);
});

test("External online Rule 2.3 events extract full issuing_college, avoid College mislabeling, default to Zonal (5 pts), and recalculate State/National live", async () => {
  const asietProfile = {
    ...profile,
    college: "ASIET, Kalady",
  };
  const externalOnlineRaw = await classify(
    {
      ...assessmentFixture,
      code: "",
      parentEvent: "",
      parentType: "",
      levelTarget: "activity",
      level: "",
      scopeProof: "",
      title: "Cloud Computing Webinar",
      organizer: "IEEE SB, CECTL",
      issuer: "IEEE SB CECTL",
      outcome: "participated",
      evidence:
        "Participated in an online technical webinar on Cloud Computing organized by IEEE PES SBC CECTL.",
    },
    async () => undefined,
    asietProfile,
  );
  const externalScan = scanResult.parse({
    ...externalOnlineRaw,
    references: [],
    authority: "unconfirmed",
  });
  assert.equal(externalScan.issuing_college, "College of Engineering Cherthala");
  assert.equal(externalScan.event_mode, "online");
  assert.equal(externalScan.code, "2.3");
  assert.equal(externalScan.level, "Zonal");
  assert.equal(externalScan.registration_reach, "multi_college_zonal");

  const draft = blank(4);
  draft.files = [
    {
      id: crypto.randomUUID(),
      type: "image/jpeg",
      hash: "c".repeat(64),
      name: "cectl.jpg",
    },
  ];
  const filled = fillFromScans(draft, [externalScan], [], asietProfile);
  assert.equal(filled.issuing_college, "College of Engineering Cherthala");
  assert.equal(filled.event_mode, "online");
  assert.equal(filled.registration_reach, "multi_college_zonal");
  assert.equal(filled.level, "Zonal");

  const externalEntry = assess(filled, [externalScan], [], asietProfile);
  const externalRow = calculateLedger(asietProfile, [externalEntry]).rows[0];
  assert.equal(externalRow.status, provisional);
  assert.equal(externalRow.provisional, 5);
  assert.match(externalRow.reason, /External college · Online \(open registration\)/);
  assert.match(
    externalRow.reason,
    /Possible State \(10 pts\) \/ National \(15 pts\) — attach the event poster or brochure confirming All-Kerala or National scope for SFA verification\./,
  );

  // Manually changing reach/level to State (10 pts) or National (15 pts) recalculates live without zeroing.
  const stateEntry = assess(
    { ...filled, level: "State", registration_reach: "all_kerala_state" },
    [externalScan],
    [],
    asietProfile,
  );
  const stateRow = calculateLedger(asietProfile, [stateEntry]).rows[0];
  assert.equal(stateRow.status, provisional);
  assert.equal(stateRow.provisional, 10);
  assert.match(
    stateRow.reason,
    /Evidence recommended: attach event announcement\/poster/,
  );

  const nationalEntry = assess(
    { ...filled, level: "National", registration_reach: "national" },
    [externalScan],
    [],
    asietProfile,
  );
  const nationalRow = calculateLedger(asietProfile, [nationalEntry]).rows[0];
  assert.equal(nationalRow.status, provisional);
  assert.equal(nationalRow.provisional, 15);
  assert.match(
    nationalRow.reason,
    /Evidence recommended: attach event announcement\/poster/,
  );

  // Statewide body (Kerala Chapter / KTU) pre-selects State (10 pts).
  const keralaChapterScan = scanResult.parse({
    ...(await classify(
      {
        ...assessmentFixture,
        code: "",
        parentEvent: "",
        parentType: "",
        levelTarget: "activity",
        level: "",
        scopeProof: "",
        title: "Smart Grid Technical Seminar",
        organizer: "IEEE PES Kerala Chapter",
        issuer: "IEEE PES Kerala Chapter",
        outcome: "participated",
        evidence:
          "Participated in an online technical seminar organized by IEEE PES Kerala Chapter.",
      },
      async () => undefined,
      asietProfile,
    )),
    references: [],
    authority: "unconfirmed",
  });
  assert.equal(keralaChapterScan.level, "State");
  assert.equal(keralaChapterScan.registration_reach, "all_kerala_state");
  const keralaChapterEntry = assess(
    fillFromScans(draft, [keralaChapterScan], [], asietProfile),
    [keralaChapterScan],
    [],
    asietProfile,
  );
  assert.equal(
    calculateLedger(asietProfile, [keralaChapterEntry]).rows[0].provisional,
    10,
  );

  // Own college (IEEE SB ASIET for ASIET student) and undetermined issuer (IEEE PES) fall back to College (2 pts).
  const ownCollegeScan = scanResult.parse({
    ...(await classify(
      {
        ...assessmentFixture,
        code: "",
        parentEvent: "",
        parentType: "",
        levelTarget: "activity",
        level: "",
        scopeProof: "",
        title: "Python Coding Bootcamp",
        organizer: "IEEE SB ASIET",
        issuer: "IEEE SB ASIET",
        outcome: "participated",
        evidence:
          "Participated in an online technical Python coding bootcamp by IEEE SB ASIET.",
      },
      async () => undefined,
      asietProfile,
    )),
    references: [],
    authority: "unconfirmed",
  });
  assert.equal(
    ownCollegeScan.issuing_college,
    "Adi Shankara Institute of Engineering and Technology",
  );
  assert.equal(ownCollegeScan.level, "College");
  assert.equal(ownCollegeScan.registration_reach, "own_college");
  const ownRow = calculateLedger(asietProfile, [
    assess(
      fillFromScans(draft, [ownCollegeScan], [], asietProfile),
      [ownCollegeScan],
      [],
      asietProfile,
    ),
  ]).rows[0];
  assert.equal(ownRow.provisional, 2);

  const unknownIssuerScan = scanResult.parse({
    ...(await classify(
      {
        ...assessmentFixture,
        code: "",
        parentEvent: "",
        parentType: "",
        levelTarget: "activity",
        level: "",
        scopeProof: "",
        title: "AI Technical Talk",
        organizer: "IEEE PES",
        issuer: "IEEE PES",
        outcome: "participated",
        evidence: "Participated in an online AI technical talk by IEEE PES.",
      },
      async () => undefined,
      asietProfile,
    )),
    references: [],
    authority: "unconfirmed",
  });
  assert.equal(unknownIssuerScan.issuing_college, "");
  assert.equal(unknownIssuerScan.level, "College");
});
