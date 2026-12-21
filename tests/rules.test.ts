import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateLedger as calc,
  suggestActivities,
  asiet,
  evaluateRules,
  checkCourse,
} from "../lib/engine";
import { rules } from "../lib/catalog";
import {
  profileSchema,
  blank,
  initial,
  update,
  empty,
  type Entry,
} from "../lib/model";
const p = {
  ...initial,
  name: "Test Student",
  admission: "2024-08-01",
  graduation: "2028-06-30",
};
function make(code: string, details: Partial<Entry> = {}): Entry {
  return {
    ...blank(5),
    title: crypto.randomUUID(),
    organizer: "Host",
    date: "2025-03-01",
    code,
    level:
      code === "3.15" ? "National" : code === "3.16" ? "International" : "",
    holder: p.name,
    assessment: {
      issuerVerified: false,
      levelConfirmed: true,
      flags: [],
      missing: [],
      referenceNote: "",
    },
    files: [
      {
        id: crypto.randomUUID(),
        hash: crypto.randomUUID(),
        type: "image/png",
        name: "certificate.png",
      },
    ],
    proof: true,
    approved: true,
    ...details,
  };
}
test("63 rule codes with physical source pages", () => {
  assert.equal(new Set(rules.map((r) => r.code)).size, 63);
  for (const r of rules) assert.equal(r.pdf, r.page + 3);
});
test("independent targets and surplus", () => {
  assert.equal(calc(p, []).total, 120);
  assert.equal(calc({ ...p, category: "Lateral entry" }, []).total, 90);
  assert.equal(calc({ ...p, category: "PwD" }, []).total, 60);
  const l = calc(p, [
    make("2.2", { level: "National", rank: "First" }),
    make("2.8", { result: "First" }),
    make("2.21", { result: "IELTS Academic", score: 8 }),
    make("2.22", { result: "GRE", score: 320 }),
  ]);
  assert.equal(l.raw, 120);
  assert.equal(l.remaining, 80);
  assert.deepEqual(calc(p, []).groups, [0, 0, 0]);
});
test("winning replaces participation and technical events share their cap", () => {
  const a = make("2.1", { level: "State" }),
    b = make("2.2", { title: a.title, level: "National", rank: "First" });
  assert.equal(calc(p, [a]).raw, 10);
  assert.deepEqual(
    calc(p, [a, b]).rows.map((r) => r.points),
    [0, 40],
  );
  assert.equal(calc(p, [a, make("2.3", { level: "Zonal" })]).raw, 15);
  assert.equal(calc(p, [a, b, make("2.3", { level: "Zonal" })]).raw, 40);
  assert.equal(calc(p, [{ ...a, approved: false }]).raw, 0);
});
test("dates, evidence and minimum duration", () => {
  for (const [days, n] of [
    [7, 0],
    [14, 10],
  ])
    assert.equal(calc(p, [make("2.20", { days })]).raw, n);
  assert.equal(calc(p, [make("2.20", { working: 10 })]).raw, 10);
  assert.equal(calc(p, [make("1.5", { issued: "2022-01-01" })]).raw, 0);
  assert.equal(
    calc(p, [make("1.5", { date: "" })]).rows[0].status,
    "Additional Evidence Required",
  );
});
test("course lists, caps and deletion", () => {
  const a = make("3.17", { hours: 30, approval: "2025" }),
    b = make("3.17", { hours: 20, approval: "2025" }),
    c = make("3.17", { hours: 20 });
  assert.equal(calc(p, [checkCourse(a, [])]).raw, 0);
  assert.equal(calc(p, [a, b, c]).raw, 40);
  assert.equal(evaluateRules(p, c).status, "Additional Evidence Required");
  const state = update(
    { ...empty, entries: [a, b] },
    { action: "delete", id: a.id },
  );
  assert.equal(calc(p, state.entries).raw, 20);
  assert(
    !suggestActivities(p, calc(p, [a, b])).some((x) => x.r.code === "3.17"),
  );
});
test("duplicate bytes and progression", () => {
  const a = make("2.5", {
    files: [
      {
        hash: "1".repeat(64),
        id: crypto.randomUUID(),
        type: "image/png",
        name: "a",
      },
    ],
  });
  assert.equal(calc(p, [a, make("2.5", { files: a.files })]).raw, 5);
  assert.equal(
    calc(p, [
      make("3.10", { result: "Filed", identity: "X" }),
      make("3.10", { result: "Published", identity: "X" }),
    ]).raw,
    30,
  );
});
test("ASIET single review outcome and missing proof", () => {
  const profile = {
    ...p,
    college: "Adi Shankara Institute of Engineering and Technology",
  };
  const a = make("3.1", { result: "Visit", days: 6, working: 4, size: 4 });
  assert.match(evaluateRules(profile, a).reason, /Group II/);
  assert.equal(calc(profile, [a]).raw, 5);
  assert.deepEqual(calc(profile, [a]).groups, [0, 0, 5]);
  assert.equal(calc(profile, [{ ...a, size: 3 }]).raw, 0);
  assert.equal(calc(profile, [{ ...a, working: 5 }]).raw, 0);
});
test("hackathon and standardized test bands", () => {
  for (const [code, result, score, n] of [
    ["3.15", "Second", 0, 35],
    ["3.15", "Participation", 0, 0],
    ["3.16", "Participation", 0, 30],
    ["2.22", "GATE AIR", 5001, 25],
    ["2.21", "TOEFL iBT", 94, 20],
  ] as const)
    assert.equal(calc(p, [make(code, { result, score })]).raw, n);
});
test("academic years and shared caps", () => {
  assert.equal(
    calc(p, [make("1.24", { year: "2024" }), make("1.24", { year: "2024" })])
      .raw,
    5,
  );
  assert.equal(
    calc(p, [make("1.11", { years: 2 }), make("1.12", { hours: 100 })]).raw,
    40,
  );
});

test("Each rule stays within its programme scope and cannot self-verify", () => {
  for (const rule of rules) {
    const entry = make(rule.code);
    const ledger = calc(p, [entry]);
    assert.equal(ledger.verified, 0);
    assert.equal(ledger.rows.length, 1);
    assert.ok(ledger.raw >= 0 && Number.isFinite(ledger.raw));
    if (rule.cap !== null) assert.ok(ledger.raw <= rule.cap);
    else assert.equal(ledger.raw, 0);
  }
});

test("Academic profiles derive admission year, omit preferences and enforce B.Tech semesters", () => {
  const input = {
    ...p,
    name: "Test Student",
    college: "Test college",
    register: "KTU24",
    branch: "CSE",
  };
  for (let semester = 1; semester <= 8; semester++)
    assert.equal(
      profileSchema.parse({ ...input, semester }).semester,
      semester,
    );
  for (const semester of [0, 1.5, 9, 12])
    assert.ok(!profileSchema.safeParse({ ...input, semester }).success);
  assert.ok(
    profileSchema.safeParse({ ...input, programme: "B.Des", semester: 9 })
      .success,
  );
  assert.ok(
    !profileSchema.safeParse({ ...input, admission: "2028-11-01" }).success,
  );
  const result = profileSchema.parse({
    ...input,
    interests: "unrelated",
    time: 0,
    asiet: true,
    admissionYear: 1999,
  });
  assert.deepEqual(result, { ...input, admissionYear: 2024 });
  assert.equal(asiet(result), false);
});
test("Only college identity controls ASIET checks and printed group interpretation", () => {
  const iv = make("3.1", { result: "Visit", days: 5, working: 4, size: 4 });
  for (const college of [
    "A.S.I.E.T., Kalady",
    "ASIET",
    "Adi Sankara Institute of Engineering & Technology",
    "Adi Shankara Institute of Engineering and Technology, Kalady",
  ]) {
    const profile = { ...p, college, asiet: false };
    assert.equal(asiet(profile), true);
    assert.equal(evaluateRules(profile, iv).status, "AI Eligible");
    assert.equal(calc(profile, [iv]).raw, 5);
  }
  const other = { ...p, college: "Other college", asiet: true };
  assert.equal(asiet(other), false);
  assert.equal(calc(other, [iv]).raw, 5);
});
test("Suggestions prioritize group deficits and honor the remaining credit and shared caps", () => {
  const ledger = calc(p, []);
  for (const deficits of [
    [0, 3, 20],
    [12, 8, 0],
    [3, 20, 5],
    [0, 0, 0],
  ]) {
    const ranked = suggestActivities(p, { ...ledger, deficits });
    if (Math.max(...deficits) > 0)
      assert.equal(
        ranked[0].r.group,
        deficits.indexOf(Math.max(...deficits)) + 1,
      );
    else assert.equal(ranked.length, 0);
    for (const x of ranked)
      assert.ok(x.potential > 0 && x.potential <= deficits[x.r.group - 1]);
  }
});

test("Every handbook category has a checked example and a documented base value", () => {
  // Independently transcribed examples in numerical order. Sports has an unspecified cap.
  const examples = [
    [
      20, 40, 30, 5, 5, 5, 10, 5, 10, 5, 30, 20, 15, 15, 15, 15, 15, 25, 20, 5,
      5, 20, 5, 5,
    ],
    [
      20, 40, 15, 25, 5, 5, 10, 20, 5, 10, 5, 5, 5, 5, 5, 5, 5, 5, 5, 10, 30,
      30,
    ],
    [5, 5, 15, 10, 5, 5, 5, 25, 30, 20, 40, 40, 40, 40, 40, 40, 12],
  ];
  let count = 0;
  for (const rule of rules) {
    const [group, n] = rule.code.split(".").map(Number);
    const expected = examples[group - 1][n - 1];
    const result =
      rule.kind === "choice" || rule.kind === "test"
        ? Object.keys(rule.options)[0]
        : "";
    const e = make(rule.code, {
      level: rule.code === "3.16" ? "International" : "National",
      result,
      end: "2025-08-30",
      identity: "activity",
      year: "2025",
      rank: "First",
      days:
        rule.code === "1.6"
          ? 2
          : rule.code === "1.7"
            ? 7
            : rule.code === "2.14"
              ? 6
              : 14,
      hours: rule.code === "3.17" ? 12 : 100,
      years: 2,
      months: 4,
      size:
        rule.code === "3.2"
          ? 30
          : rule.code === "3.1"
            ? 4
            : rule.code === "2.19"
              ? 2
              : 1,
      approval: "published list",
      score: rule.code === "2.22" ? 320 : 105,
    });
    const row = calc(p, [e]).rows[0];
    assert.equal(row.group, group);
    assert.equal(row.raw, expected, rule.code);
    assert.equal(
      row.points,
      rule.cap === null ? 0 : expected,
      rule.code + " " + row.reason,
    );
    count++;
  }
  assert.equal(count, 63);
});
