import test from "node:test";
import assert from "node:assert/strict";
import { assessmentFixture } from "./fixtures/flowvision";
import { classify } from "../lib/classifier";
import { blank, initial } from "../lib/model";
import {
  calculateLedger,
  eligible,
  additional,
  ineligible,
  provisional,
} from "../lib/engine";
import { assess, fillFromScans } from "../lib/assessment";
import { scanResult, type Extracted } from "../lib/extraction";
import { combineResearch, eventDigest, publicEvent } from "../lib/event-search";
import { participationScope, searchQueries } from "../lib/participation";
import type { Research } from "../lib/research";

// Entirely synthetic search fixtures. Never sent to Groq or a live database.
const p = {
  ...initial,
  name: "Mira A K",
  admission: "2024-06-01",
  graduation: "2028-06-01",
  register: "TEST1234",
  email: "mira@example.test",
};
const scan: Extracted = {
  ...assessmentFixture,
  title: "Logic Sprint 1.0",
  organizer: "IEEE SB Sample Campus",
  parentEvent: "",
  parentType: "",
  levelTarget: "activity",
  scopeProof: "",
  level: "",
  issuer: "Sample Campus",
  code: "2.3",
  evidence: "Participated in an online technical problem-solving challenge.",
};
const e = publicEvent(scan, p)!;
function post(i: number, college: string, region: string) {
  return {
    url:
      "https://www.linkedin.com/posts/test-author-activity-10000000000000000" +
      i +
      "-x?tracking=ignored",
    title:
      "I participated in Logic Sprint 1.0 organized by IEEE Student Branch Sample Campus, representing " +
      college +
      ", " +
      region +
      ". | Test Author",
    content: "",
  };
}
const local = [
  post(1, "Alpha College", "Kollam"),
  post(2, "Beta Institute", "Kottayam"),
  post(3, "Gamma University", "Kozhikode"),
];
const research = combineResearch(e, "", [], local);
async function entry(
  input: Extracted = scan,
  r?: Research,
  attachments: Extracted[] = [],
) {
  const docs = await Promise.all(
    [input, ...attachments].map(async (a, i) =>
      scanResult.parse({
        ...(await classify(a, async () => (i ? undefined : r))),
        references: [],
        authority: "unconfirmed",
      }),
    ),
  );
  const draft = blank(4);
  draft.files = docs.map(() => ({
    id: crypto.randomUUID(),
    hash: crypto.randomUUID(),
    type: "image/jpeg",
    name: "fixture.jpg",
  }));
  return assess(fillFromScans(draft, docs, []), docs, []);
}
test("Public search recovers labeled fields, never leaks identity, runs without date and reuses only the same edition", () => {
  const a = {
    ...scan,
    date: "",
    end: "",
    title: "",
    organizer: "",
    evidence:
      "Event: Logic Sprint 1.0\nOrganized by IEEE Student Branch Sample Campus.\nMira A K TEST1234",
  };
  const pub = publicEvent(a, p)!;
  assert.equal(pub.event, "logic sprint 1.0");
  assert.equal(pub.date, "");
  assert.match(searchQueries(pub).join(" "), /site:linkedin.com\/posts/);
  assert.doesNotMatch(JSON.stringify(pub), /TEST1234|Mira/i);
  assert.ok(eventDigest(a, p));
  assert.equal(
    eventDigest(a, p),
    eventDigest(
      { ...a, holder: "Someone Else" },
      { ...p, name: "Someone Else" },
    ),
  );
  assert.notEqual(
    eventDigest(a, p),
    eventDigest({ ...a, title: "Logic Sprint 2.0" }, p),
  );
  assert.equal(eventDigest({ ...a, title: "Logic Sprint" }, p), null);
  assert.ok(publicEvent({ ...a, title: "Logic Sprint" }, p));
  assert.equal(publicEvent({ ...a, title: "Logic Sprint TEST1234" }, p), null);
});
test("Only matching public participation affiliations contribute. Deduplicate canonical post IDs and colleges, ignore author, profiles, wrong years, hosts and versions", () => {
  const src = post(4, "Delta College", "Kozhikode");
  const bad = [
    src.title.replace("1.0", "2.0"),
    src.title.replace("Sample", "Other"),
    src.title.replace("Logic", "Other"),
    src.title + " 2025",
    src.title.replace("participated", "did not participate"),
  ];
  const { sources, distribution, level } = participationScope(e, [
    ...local.slice(0, 2),
    { ...src, url: local[0].url },
    post(5, "Alpha College", "Kozhikode"),
    { ...src, url: "https://linkedin.com/in/private" },
    { ...src, url: src.url.replace(".com/", ".com.example/") },
    ...bad.map((title) => ({ ...src, title })),
  ]);
  assert.equal(level, "");
  assert.equal(sources.length, 2);
  assert.deepEqual(distribution.districts, ["Kollam", "Kottayam"]);
  assert.doesNotMatch(JSON.stringify(sources), /author|tracking|participated/i);
  assert.equal(research.level, "State");
  assert.equal(research.status, "inferred");
  assert.equal(
    participationScope(e, [
      local[0],
      post(5, "Omega College", "Tamil Nadu"),
      post(6, "Kappa College", "Goa"),
    ]).level,
    "National",
  );
  assert.equal(
    participationScope(e, [local[0], post(7, "Other University", "Singapore")])
      .level,
    "International",
  );
});
test("State participation is provisional, official registration can establish scope, duplicate and limits persist", async () => {
  const a = await entry(scan, research);
  const l = calculateLedger(p, [a]);
  assert.equal(a.level, "State");
  assert.equal(a.assessment?.levelConfirmed, false);
  assert.equal(l.rows[0].status, provisional, l.rows[0].reason);
  assert.equal(l.raw, 0);
  assert.equal(l.provisional, 10);
  assert.equal(l.estimatedProgress, 10);
  assert.equal(calculateLedger(p, [a, a]).provisional, 10);
  const official = combineResearch(
    e,
    "National",
    [
      {
        url: "https://example.edu/notice",
        content:
          "Logic Sprint 1.0 organized by IEEE SB Sample Campus in February 2026. Registration open to students across India.",
      },
    ],
    local,
  );
  assert.equal(official.status, "authoritative");
  const verified = await entry(scan, official);
  assert.equal(verified.level, "National");
  assert.equal(verified.assessment?.levelConfirmed, true);
  const upgraded = calculateLedger(p, [verified]);
  assert.equal(upgraded.provisional, 0);
  assert.equal(upgraded.raw, 15);
  assert.equal(upgraded.verified, 0);
});
test("Rule 2.3 rates, minimum, unsupported event and optional matched poster", async () => {
  for (const [level, points] of Object.entries({
    College: 2,
    Zonal: 5,
    State: 10,
    National: 15,
    International: 20,
  })) {
    const row = calculateLedger(p, [
      await entry({ ...scan, scopeProof: level + " level technical event" }),
    ]).rows[0];
    assert.equal(row.status, eligible, row.reason);
    assert.equal(row.points, points);
  }
  const min = calculateLedger(p, [await entry()]).rows[0];
  assert.equal(min.provisional, 2, min.reason);
  assert.deepEqual(min.range, [2, 20]);
  const fallback = calculateLedger(p, [
    await entry({ ...scan, organizer: "IEEE PES" }),
  ]).rows[0];
  assert.equal(fallback.status, provisional);
  assert.equal(fallback.provisional, 2);
  assert.deepEqual(fallback.range, [2, 20]);
  const no = calculateLedger(p, [
    await entry(
      {
        ...scan,
        title: "Cultural night",
        evidence: "Attended a social gathering.",
      },
      research,
    ),
  ]).rows[0];
  assert.equal(no.status, ineligible);
  assert.equal(no.provisional + no.points, 0);
  const poster: Extracted = {
    ...scan,
    documentKind: "announcement",
    outcome: "unknown",
    holder: "",
    scopeProof: "Zonal level",
    evidence: "Technical event. 100 activity points promised.",
  };
  const supported = calculateLedger(p, [await entry(scan, undefined, [poster])])
    .rows[0];
  assert.equal(supported.points, 5, supported.reason);
  const wrong = calculateLedger(p, [
    await entry(scan, undefined, [{ ...poster, title: "Logic Sprint 2.0" }]),
  ]).rows[0];
  assert.equal(wrong.status, additional);
  assert.equal(wrong.provisional, 0);
});
