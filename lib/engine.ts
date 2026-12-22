import {activeEvent, listingExpiry} from "./event-dates";
import { needsLevel } from "./research";
import {
  externalOnlineStatus,
  levelBasedRules,
  organizerScopeLevel,
} from "./event-context";
import {
  bands,
  byCode,
  conflict,
  levels,
  rules,
  targets,
  maximum,
} from "./catalog";
import {
  reachToLevel,
  today,
  type Entry,
  type Profile,
  type Opportunity,
} from "./model";
export const clean = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
export function asiet({ college }: Pick<Profile, "college">) {
  // Recognize the acronym (including A.S.I.E.T.) or the institute name.
  return (
    /\ba[\s.]*s[\s.]*i[\s.]*e[\s.]*t\b/i.test(college) ||
    /adh?ish?ankarainstituteofengineering/.test(clean(college)) ||
    /^adh?ish?ankara(kalady)?$/.test(clean(college))
  );
}
export const approvalCodes = [
  "1.1",
  "1.2",
  "1.3",
  "2.1",
  "2.2",
  "3.15",
  "3.16",
  "3.17",
];
export function checkCourse(e: Entry, events: Opportunity[]) {
  if (e.code !== "3.17") return e;
  const listed = events.some(
    (x) =>
      x.code === "3.17" &&
      x.list &&
      clean(e.approval) === clean(x.list) &&
      clean(e.title) === clean(x.title) &&
      clean(e.organizer) === clean(x.organizer) &&
      e.hours === x.hours,
  );
  return listed ? e : { ...e, uncertain: true };
}
export const winners = [
  "1.2",
  "1.3",
  "1.13",
  "2.2",
  "2.4",
  "2.8",
  "2.10",
  "3.15",
  "3.16",
];
export const annual = (e: Entry) =>
  ["1.23", "1.24", "2.13"].includes(e.code) ||
  (["2.12", "2.16"].includes(e.code) && e.result !== "Event coordinator");
export function inputs(e: Entry) {
  const c = e.code,
    fields: Partial<
      Record<
        "days" | "hours" | "months" | "years" | "size" | "working" | "score",
        string
      >
    > = {};
  if (
    ["1.6", "1.7", "1.9", "1.17", "1.20", "2.14", "2.20", "3.1"].includes(c) ||
    (c === "2.19" && /Workshop|Project/.test(e.result))
  )
    fields.days = "Calendar days";
  if (["2.20", "3.1"].includes(c)) fields.working = "Working days";
  if (["1.12", "1.17", "3.17"].includes(c)) fields.hours = "Documented hours";
  if (c === "3.3" || e.result === "Six-month internship")
    fields.months = "Completed months";
  if (
    ["1.11", "2.11", "2.15", "2.16", "2.17", "2.18", "2.19"].includes(c) ||
    e.result.startsWith("One year")
  )
    fields.years = "Academic years";
  if (
    ["1.23", "2.13", "2.14", "2.15", "3.2", "3.1"].includes(c) ||
    (c === "2.19" && e.result === "Member")
  )
    fields.size =
      (
        {
          "1.23": "Selected editors",
          "2.13": "Representatives in class",
          "2.14": "Coordinators in class",
          "2.15": "Selected for role",
          "3.1": "Relevant industries",
          "3.2": "Class strength",
        } as Record<string, string>
      )[c] || "Club activities";
  if (Object.hasOwn(bands, e.result) || e.result === "GATE AIR")
    fields.score =
      e.result === "GATE AIR"
        ? "All India rank"
        : e.result === "CAT"
          ? "Percentile"
          : "Test score";
  return fields;
}
export function classifyActivity(text: string) {
  const hints: [RegExp, string][] = [
    [/industrial visit coordinator/i, "2.14"],
    [/industrial (visit|training) report/i, "3.1"],
    [
      /tech(?:no|nical)?[- ]?(?:cultural[- ]?)?fest|techno[- ]?cultural\b|techfest\b/i,
      /prize|winner/i.test(text) ? "2.2" : "2.1",
    ],
    [/international hackathon/i, "3.16"],
    [/(?=.*national hackathon)(?=.*(?:prize|winner))/i, "3.15"],
    [/nptel|swayam|skilling course/i, "3.17"],
    [/long.term internship/i, "3.3"],
    [/internship|clinical exposure/i, "2.20"],
    [/tech.?fest/i, /prize|winner/i.test(text) ? "2.2" : "2.1"],
    [/tree plant/i, "1.10"],
    [/blood don/i, "1.8"],
    [/workshop|webinar|conference|seminar/i, "2.5"],
    [/first aid|fire safety|CPR/i, "1.20"],
    [/driving licen/i, "1.5"],
    [/swimming/i, "1.21"],
    [/patent/i, "3.10"],
    [/toefl|ielts|pte academic/i, "2.21"],
    [/class representative/i, "2.13"],
  ];
  return (
    hints.find(([re]) => re.test(text))?.[1] ||
    rules.find((r) => clean(r.name) === clean(text))?.code ||
    ""
  );
}
export const statuses = [
  "AI Eligible",
  "Provisional Points",
  "Additional Evidence Required",
  "Not Eligible",
  "Potentially Suspicious",
  "Duplicate Certificate",
  "Issuer Verified",
  "SFA Approved",
  "SFA Rejected",
] as const;
export const [
  eligible,
  provisional,
  additional,
  ineligible,
  suspicious,
  duplicate,
  issuerVerified,
] = statuses;
export type Status = (typeof statuses)[number];
export const counts = (s: string) => s === eligible || s === issuerVerified || s === "SFA Approved";
export const assessmentLabel = (s: string) =>
  s === issuerVerified
    ? eligible
    : s === duplicate
      ? ineligible
      : s === suspicious
        ? additional
        : s;
export const isProvisional = (s: string) => s === provisional;
function holderKey(name: string) {
  return name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/^(mr|mrs|ms|dr|shri)\.?\s+/, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .sort()
    .join(" ");
}
function possibleTranscription(a: string, b: string) {
  const left = clean(a),
    right = clean(b);
  return (
    left.length >= 6 &&
    left.length === right.length &&
    [...left].filter((ch, i) => ch !== right[i]).length === 1
  );
}
export function evaluateRules(p: Profile, e: Entry) {
  const r = byCode[e.code],
    c = e.code,
    v = e.result,
    assessment = e.assessment,
    isIV = c === "3.1" && asiet(p);
  const group = r?.group || 0;
  const isLevelBased = (levelBasedRules as readonly string[]).includes(c);
  const info = assessment?.classification;
  const scopeInfo = externalOnlineStatus(
    {
      issuing_college: e.issuing_college || assessment?.issuing_college,
      event_mode: e.event_mode || assessment?.event_mode,
      organizer: e.organizer,
      issuer: e.issuer,
      location: e.location,
      evidence: e.notes,
      scopeProof: e.notes,
      title: e.title,
      parentEvent: e.parentEvent,
    },
    p.college,
  );
  const orgScope = organizerScopeLevel({
    organizer: e.organizer,
    issuer: e.issuer,
    parentEvent: e.parentEvent,
    scopeProof: e.notes,
    evidence: e.notes,
  });
  const isExternalOnline =
    ["2.3", "2.4"].includes(c) &&
    scopeInfo.isExternalOnline &&
    orgScope !== "State";
  const baselineLevel = isLevelBased
    ? info?.reported ||
      info?.supportingLevel ||
      (assessment?.research?.level &&
      (assessment.levelConfirmed ||
        assessment.research.status === "inferred")
        ? assessment.research.level
        : "") ||
      (orgScope === "State" ? "State" : isExternalOnline ? "Zonal" : orgScope) ||
      "College"
    : "";
  const effectiveLevel = isLevelBased
    ? e.level ||
      (e.registration_reach ? reachToLevel[e.registration_reach] : "") ||
      baselineLevel
    : e.level;
  let raw =
    r?.options[
      r.kind === "level"
        ? effectiveLevel
        : r.kind === "fixed"
          ? "Completed"
          : v
    ] || (isLevelBased ? Number(r?.options[baselineLevel || "College"] || 0) : 0);
  if (typeof raw !== "number") raw = 0;
  const review: string[] = [...(assessment?.missing || [])],
    flags = [...(assessment?.flags || [])],
    fail: string[] = [];
  let approvalPending = false;
  if (info?.disqualified) fail.push(info.disqualified);
  const inferred =
    !!effectiveLevel &&
    assessment?.research?.status === "inferred" &&
    assessment.research.level === effectiveLevel &&
    assessment.research.sources.length > 0 &&
    !assessment.levelConfirmed &&
    info?.reported !== effectiveLevel &&
    info?.supportingLevel !== effectiveLevel;
  const levelUnconfirmed =
    isLevelBased &&
    !assessment?.levelConfirmed &&
    info?.reported !== effectiveLevel &&
    info?.supportingLevel !== effectiveLevel;
  const evidenceRecommended =
    isExternalOnline &&
    levelUnconfirmed &&
    !inferred &&
    ["State", "National"].includes(effectiveLevel);
  const advisorConfirmed = e.sfa?.status === "Approved";
  const scopePending = !advisorConfirmed && (inferred || levelUnconfirmed);
  const range =
    c === "2.3" && scopePending && info?.technical && !info.disqualified
      ? [
          Number(isExternalOnline ? r.options.Zonal : r.options.College),
          maximum(r),
        ]
      : undefined;
  const need = (b: unknown, s: string) => {
    if (!b) review.push(s);
  };
  const min = (n: number | undefined, m: number, label: string) => {
    if (n === undefined) review.push("Document " + label);
    else if (n < m) fail.push("Minimum " + m + " " + label);
  };
  const max = (n: number | undefined, m: number, label: string) => {
    if (n === undefined) review.push("Document " + label);
    else if (n > m) fail.push("Maximum " + m + " " + label);
  };
  need(r, "Select a numbered KTU activity");
  need(e.date, "Missing activity date");
  need(e.organizer, "Missing organizer");
  need(
    assessment && e.files.length,
    "Attach the certificate and run the AI check.",
  );
  if (assessment) {
    need(e.proof, "Include evidence that the activity took place.");
    if (!e.holder || !holderKey(e.holder))
      review.push("Provide the certificate holder’s name.");
    else if (
      holderKey(e.holder) !== holderKey(p.name) &&
      clean(e.holder) !== clean(p.name)
    ) {
      if (possibleTranscription(e.holder, p.name))
        review.push(
          "One letter differs between the certificate holder and profile. Check the spelling and provide a clearer scan or correct the profile before counting points.",
        );
      else flags.push("Certificate holder does not match the registered name.");
    }
  }
  if (e.date && e.end && e.end < e.date) flags.push("End precedes start");
  if (e.issued && e.issued < (e.end || e.date))
    flags.push("Certificate issue date precedes activity completion.");
  if (
    (e.code === "3.15" && e.level && e.level !== "National") ||
    (e.code === "3.16" && e.level && e.level !== "International")
  )
    flags.push("Event level conflicts with hackathon category");
  if (
    [e.date, e.end, e.issued].some(
      (d) => d && (d < p.admission || d > p.graduation || d > today()),
    )
  )
    fail.push("Date outside completed programme period");
  if (e.outcome === "won" && ["1.1", "2.1", "2.3"].includes(c))
    review.push("Use the corresponding winning category and rank.");
  if (e.uncertain && assessment)
    review.push("Match the course and duration to a published KTU list.");
  if (r?.cap === null) {
    if (isLevelBased) approvalPending = true;
    else
      review.push(
        "The handbook does not specify the segment limit. Supply the applicable published limit.",
      );
  }

  if (c === "3.15" && e.level === "National" && v === "Participation")
    fail.push("The national hackathon rule requires a prize.");
  if (isLevelBased) {
    if (
      levels.indexOf(effectiveLevel) > levels.indexOf(baselineLevel) &&
      !assessment?.levelConfirmed &&
      info?.reported !== effectiveLevel &&
      info?.supportingLevel !== effectiveLevel &&
      !advisorConfirmed && !evidenceRecommended
    ) {
      review.push(
        "Selected level exceeds stated or inferred scope. Attach an official event announcement or brochure.",
      );
    }
  } else if (
    needsLevel(c) &&
    !scopePending &&
    (!e.level ||
      (!assessment?.levelConfirmed &&
        info?.reported !== e.level &&
        info?.supportingLevel !== e.level))
  ) {
    review.push(
      "Event level not confirmed. Attach the official event announcement or brochure.",
    );
    raw = 0;
  }
  if (approvalCodes.includes(c) && (!needsLevel(c) || !!effectiveLevel)) {
    if (!e.approved && !(advisorConfirmed && e.sfa?.approvalProof)) {
      if (["1.1", "1.2", "1.3", "2.1", "2.2"].includes(c)) {
        approvalPending = true;
      } else {
        review.push(
          ["1.1", "1.2", "1.3"].includes(c)
            ? "KTU organization or approval covering this activity is required. College affiliation and festival level alone are insufficient."
            : "Confirm official approval or event scope",
        );
      }
    }
  }
  if (["1.2", "1.3", "2.4", "1.13"].includes(c))
    need(
      ["First", "Second", "Third"]
        .slice(0, c === "1.13" ? 2 : 3)
        .includes(e.rank),
      "Eligible prize rank required",
    );
  if (c === "2.2") need(e.rank || e.outcome === "won", "Winner proof required");
  if (annual(e) || c === "1.4")
    need(
      /^\d{4}$/.test(e.year) &&
        Number(e.year) >= Number(p.admission.slice(0, 4)) - 1 &&
        Number(e.year) <= Number(p.graduation.slice(0, 4)),
      "Enter academic year starting in programme",
    );
  if (c === "1.4") need(e.identity, "Identify magazine edition");
  if (["3.5", "3.6", "3.7", "3.10"].includes(c))
    need(e.identity, "Enter common project or progression ID");
  if (c === "1.6") {
    min(e.days, 2, "days");
    max(e.days, 2, "days");
  }
  if (c === "1.7") {
    max(e.days, 7, "days");
    if ((e.days || 0) <= 2) review.push("Check overlap with two-day tier");
  }
  if (c === "1.9") min(e.days, 5, "days");
  if (c === "1.12") min(e.hours, 100, "hours");
  if (c === "1.17") {
    min(e.days, 10, "days");
    min(e.hours, 50, "hours");
  }
  if (c === "1.20") min(e.days, 0.5, "days");
  if (c === "1.23") max(e.size, 8, "selected students");
  if (c === "2.13") max(e.size, 1, "representative");
  if (c === "2.14") {
    min(e.days, 6, "days");
    max(e.size, 2, "coordinators");
  }
  if (c === "2.15")
    max(e.size, v === "Executive" ? 1 : 2, "students in this role");
  if (inputs(e).years)
    min(e.years, ["2.11", "1.11"].includes(c) ? 2 : 1, "academic years");
  if (c === "2.19") {
    if (v === "Member") min(e.size, 2, "activities");
    if (v.startsWith("Workshop")) min(e.days, 2, "days");
    if (v.startsWith("Project")) min(e.days, 15, "days");
  }
  if (
    c === "2.5" &&
    (/college fest|tech fest/i.test(e.title) || assessment?.festivalWorkshop)
  )
    fail.push("College fest workshops are excluded.");
  if (c === "2.20" && (e.working || 0) < 10 && (e.days || 0) < 14) {
    if (
      (e.days && e.days < 10) ||
      (e.working && !e.days) ||
      (e.days && e.working)
    )
      fail.push("Needs two weeks or ten working days");
    else if (e.days)
      review.push("Provide proof of ten working days or a two-week placement.");
    else review.push("Document duration");
  }
  if (e.date && e.end) {
    const span = 1 + (Date.parse(e.end) - Date.parse(e.date)) / 86400000;
    if (
      (e.days || 0) > span ||
      (e.working || 0) > span ||
      (e.months || 0) * 28 > span ||
      (e.hours || 0) > span * 24
    )
      flags.push("Duration exceeds date range");
    if (isIV && span > 6) fail.push("ASIET allows six calendar days");
  }
  if (e.days && e.working && e.working > e.days)
    flags.push("Working days exceed calendar days.");
  if (r?.kind === "test" && Object.hasOwn(bands, v)) {
    const [a, b, d, limit] = bands[v],
      s = e.score || 0;
    raw = s >= a ? 30 : s >= b ? 25 : s >= d ? 20 : 0;
    min(e.score, d, "score");
    max(e.score, limit, "score");
    if (v === "IELTS Academic" && (s * 2) % 1)
      review.push("Use an official half-band score");
  }
  if (c === "2.22" && v === "GATE AIR") {
    min(e.score, 1, "rank");
    raw = !e.score ? 0 : e.score <= 5000 ? 30 : e.score <= 15000 ? 25 : 20;
  }
  if (c === "3.1") {
    if (isIV) min(e.days, 1, "calendar day");
    if (![5, 6].includes(e.semester)) fail.push("Only S5 or S6");
    if (v === "Training")
      need(e.approved, "Include same-period training proof and a report.");
    else need((e.size || 0) >= 4, "Four relevant industries required");
    if (isIV) {
      max(e.days, 6, "calendar days");
      max(e.working, 4, "working days");
      need(
        e.approved,
        "Include the certified industrial visit report and observations.",
      );
    }
  }
  if (c === "3.2") min(e.size, 30, "students");
  if (c === "3.3") {
    min(e.months, 3.5, "months");
    need(e.end, "Missing completion date");
  }
  if (c === "3.7" && v === "Six-month internship") min(e.months, 6, "months");
  if (c === "3.17") {
    raw = e.hours || 0;
    need(e.approval, "Published approval list version required");
    need(raw && Number.isInteger(raw), "Document whole approved hours");
  }
  if (!needsLevel(c) || e.level)
    need(raw, "No matching numeric value for this level or result");
  let status: Status = flags.length
    ? suspicious
    : fail.length
      ? ineligible
      : review.length
        ? additional
        : approvalPending || scopePending
          ? provisional
          : assessment?.issuerVerified
            ? issuerVerified
            : eligible;
  if (e.sfa?.status === "Rejected") status = "SFA Rejected";
  else if (e.sfa && counts(status)) status = advisorConfirmed ? "SFA Approved" : provisional;
  const provisionalReason =
    "Provisional estimate under Rule " +
    c +
    ". " +
    [
      inferred
        ? "Public participation suggests " +
          e.level +
          " scope. Provide an official statement of eligibility or reach."
        : "",
      levelUnconfirmed && !inferred
        ? isExternalOnline && effectiveLevel === "Zonal"
          ? "External college · Online (open registration). Defaulting to Zonal (" +
            raw +
            " pts · Pending SFA Verification). Possible State (10 pts) / National (15 pts) — attach the event poster or brochure confirming All-Kerala or National scope for SFA verification."
          : evidenceRecommended
            ? "External college · Online (open registration). Evidence recommended: attach event announcement/poster. Using " +
              effectiveLevel +
              " level (" +
              raw +
              " pts · Pending SFA Verification)."
            : "Using " +
              effectiveLevel +
              " level (Pending SFA Verification). Attach an announcement or brochure if claiming a higher level."
        : "",
      approvalPending
        ? "KTU organization or approval covering this activity is still unconfirmed."
        : "",
    ]
      .filter(Boolean)
      .join(" ");
  return {
    range: status === provisional || status === additional ? range : undefined,
    id: e.id,
    group,
    raw,
    points: 0,
    provisional: 0,
    potential: 0,
    remaining: r?.cap ?? null,
    estimatedRemaining: r?.cap ?? null,
    status: status as Status,
    reason:
      (status === "SFA Rejected" ? e.sfa?.reason || "Rejected by advisor" :
       status === "SFA Approved" ? "SFA approved · " + (e.sfa?.reason || "Evidence reviewed") :
       status === provisional && e.sfa ? (e.sfa.reason || e.sfa.requirement) : "") ||
      [...new Set([...flags, ...fail, ...review])].join(" · ") ||
      (status === provisional
        ? provisionalReason
        : "The evidence meets rule " +
          c +
          " for " +
          r?.name +
          "." +
          (c === "2.20"
            ? " Confirmed " +
              ((e.working || 0) >= 10
                ? e.working + " working days"
                : e.days + " calendar days") +
              "."
            : "") +
          (isIV ? " " + conflict : "")),
  };
}
export function fingerprint(e: Entry) {
  return [clean(e.organizer), clean(e.title), e.date].join("|");
}
function lineage(e: Entry) {
  const prefix = e.code + "|";
  if (annual(e)) return prefix + e.year;
  if (e.code === "1.9") return prefix + e.semester;
  if (e.code === "1.4") return prefix + e.year + clean(e.identity);
  if (e.identity) return "event|" + clean(e.identity);
  return fingerprint(e);
}
export function calculateLedger(p: Profile, entries: Entry[]) {
  const rows = entries.map((e) => evaluateRules(p, e));
  const target = targets[p.category],
    used: Record<string, number> = {},
    seen = new Set<string>(),
    groups = [0, 0, 0],
    verifiedGroups = [0, 0, 0];
  const eventLevel = (e: Entry) =>
    byCode[e.code]?.kind === "level" ? levels.indexOf(e.level) : 0;
  const priority = (e: Entry) =>
    winners.includes(e.code) && e.result !== "Participation" ? 1 : 0;
  const digests = new Set<string>();
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i],
      row = rows[i];
    if (!counts(row.status)) continue;
    const keys = e.files.map((f) => "hash:" + f.hash);
    if (e.serial && clean(e.serial))
      keys.push(
        "serial:" + clean(e.issuer || e.organizer) + "#" + clean(e.serial),
      );
    if (keys.some((k) => digests.has(k))) {
      row.status = duplicate;
      row.reason =
        "This file or issuer certificate number has already been counted.";
      continue;
    }
    keys.forEach((k) => digests.add(k));
  }
  const items = entries
    .map((e, i) => ({ e, row: rows[i] }))
    .filter((x) => counts(x.row.status));
  items.sort(
    (a, b) =>
      priority(b.e) - priority(a.e) ||
      eventLevel(b.e) - eventLevel(a.e) ||
      b.row.raw - a.row.raw ||
      Number(b.row.status === issuerVerified) -
        Number(a.row.status === issuerVerified) ||
      entries.indexOf(b.e) - entries.indexOf(a.e),
  );
  const duplicateKeys = (e: Entry) => {
    const keys = [lineage(e), fingerprint(e), ...e.files.map((f) => f.hash)];
    if (
      [
        "1.1",
        "1.2",
        "1.3",
        "2.1",
        "2.2",
        "2.3",
        "2.4",
        "2.7",
        "2.8",
        "2.9",
        "2.10",
        "3.15",
        "3.16",
      ].includes(e.code)
    ) {
      const title = clean(
        e.title.replace(
          /\b(participation|participant|winner|winners|prize|1st|2nd|3rd|first|second|third)\b/gi,
          "",
        ),
      );
      if (title)
        keys.push(["competition", clean(e.organizer), title, e.date].join("|"));
    }
    return keys;
  };
  for (const { e, row } of items) {
    const keys = duplicateKeys(e);
    if (keys.some((k) => seen.has(k))) {
      row.status = duplicate;
      row.reason =
        "Already counted a matching document, event, period or higher achievement.";
      continue;
    }
    keys.forEach((k) => seen.add(k));
  }
  items.sort(
    (a, b) =>
      (a.e.sfa?.reviewedAt || "").localeCompare(b.e.sfa?.reviewedAt || "") ||
      Number(b.row.status === issuerVerified) -
        Number(a.row.status === issuerVerified) ||
      a.e.date.localeCompare(b.e.date) ||
      entries.indexOf(b.e) - entries.indexOf(a.e),
  );
  for (const { e, row } of items) {
    if (!counts(row.status)) continue;
    const { scope, cap } = byCode[e.code];
    const prior = used[scope] || 0;
    row.points = Math.min(
      row.raw,
      e.sfa ? Math.min(e.sfa.confirmed, Math.max(0, target - groups[row.group-1])) : row.raw,
      cap === null ? row.raw : Math.max(0, cap - prior),
    );
    used[scope] = prior + row.points;
    row.remaining = cap === null ? null : cap - used[scope];
    if (row.points < row.raw) {
      row.reason += e.sfa ? " Limited by the recorded award, category or group balance." : " Limited by " + scope + " cap of " + cap + ".";
      if (!row.points) {
        row.status = ineligible;
        row.reason = e.sfa ? "No category or group balance remains." :
          "The " +
          scope +
          " category limit of " +
          cap +
          " points has already been reached.";
      }
    }
    groups[row.group - 1] += row.points;
    if (row.status === issuerVerified)
      verifiedGroups[row.group - 1] += row.points;
  }
  const usedWithProvisional: Record<string, number> = { ...used };
  const provisionalGroups = [0, 0, 0];
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i],
      row = rows[i];
    if (row.status !== provisional) continue;
    const keys = e.files.map((f) => "hash:" + f.hash);
    if (e.serial && clean(e.serial))
      keys.push(
        "serial:" + clean(e.issuer || e.organizer) + "#" + clean(e.serial),
      );
    if (keys.some((k) => digests.has(k))) {
      row.status = duplicate;
      row.reason =
        "This file or issuer certificate number has already been counted.";
      continue;
    }
    keys.forEach((k) => digests.add(k));
  }
  const provisionalItems = entries
    .map((e, i) => ({ e, row: rows[i] }))
    .filter((x) => x.row.status === provisional);
  provisionalItems.sort(
    (a, b) =>
      priority(b.e) - priority(a.e) ||
      eventLevel(b.e) - eventLevel(a.e) ||
      b.row.raw - a.row.raw ||
      entries.indexOf(b.e) - entries.indexOf(a.e),
  );
  for (const { e, row } of provisionalItems) {
    const keys = duplicateKeys(e);
    if (keys.some((k) => seen.has(k))) {
      row.status = duplicate;
      row.reason =
        "Already counted a matching document, event, period or higher achievement.";
      continue;
    }
    keys.forEach((k) => seen.add(k));
  }
  provisionalItems.sort(
    (a, b) =>
      a.e.date.localeCompare(b.e.date) ||
      entries.indexOf(b.e) - entries.indexOf(a.e),
  );
  for (const { e, row } of provisionalItems) {
    if (row.status !== provisional) continue;
    const { scope, cap } = byCode[e.code];
    const prior = usedWithProvisional[scope] || 0;
    row.provisional =
      Math.min(cap === null ? row.raw : Math.min(row.raw, Math.max(0, cap - prior)),
        e.sfa ? Math.max(0, target - groups[row.group - 1] - provisionalGroups[row.group - 1]) : row.raw);
    row.potential = row.provisional;
    usedWithProvisional[scope] = prior + row.provisional;
    row.estimatedRemaining =
      cap === null ? null : cap - usedWithProvisional[scope];
    if (row.provisional < row.raw) {
      row.reason += e.sfa ? " Limited by the category or group balance." : " Limited by " + scope + " cap of " + cap + ".";
      if (!row.provisional) {
        row.status = ineligible;
        row.reason = e.sfa ? "No category or group balance remains." :
          "The " +
          scope +
          " category limit of " +
          cap +
          " points has already been reached.";
      }
    }
    provisionalGroups[row.group - 1] += row.provisional;
  }
  rows.forEach((row, i) => {
    const rule = byCode[entries[i].code];
    if (rule?.cap) {
      row.remaining = Math.max(0, rule.cap - (used[rule.scope] || 0));
      row.estimatedRemaining = Math.max(
        0,
        rule.cap - (usedWithProvisional[rule.scope] || 0),
      );
    }
    if (row.range && row.estimatedRemaining !== null) {
      const available = row.estimatedRemaining + row.provisional;
      row.range =
        available && (row.status === additional || row.status === provisional)
          ? row.range.map((n) => Math.min(n, available))
          : undefined;
    }
    if (
      row.status === additional &&
      entries[i].assessment &&
      row.estimatedRemaining !== null
    )
      row.potential = Math.min(row.raw, row.estimatedRemaining);
  });
  const deficits = groups.map((g) => Math.max(0, target - g)),
    sum = (a: number[]) => a.reduce((s, x) => s + x, 0);
  const remaining = sum(deficits),
    total = target * 3,
    progress = total - remaining;
  const provisionalTotal = sum(provisionalGroups);
  const estimatedGroups = groups.map((g, i) => g + provisionalGroups[i]);
  const estimatedDeficits = estimatedGroups.map((g) => Math.max(0, target - g));
  const estimatedRemaining = sum(estimatedDeficits);
  const estimatedProgress = total - estimatedRemaining;
  return {
    rows,
    target,
    groups,
    deficits,
    used,
    total,
    progress,
    remaining,
    raw: sum(groups),
    verified: sum(verifiedGroups),
    verifiedGroups,
    sfaPoints: sum(rows.map(row=>row.status==="SFA Approved"?row.points:0)),
    aiPoints: sum(rows.map(row=>row.status===eligible?row.points:0)),
    percent: Math.round((100 * progress) / total),
    provisional: provisionalTotal,
    provisionalGroups,
    estimatedGroups,
    estimatedDeficits,
    estimatedProgress,
    estimatedRemaining,
    estimatedRaw: sum(groups) + provisionalTotal,
    estimatedPercent: Math.round((100 * estimatedProgress) / total),
  };
}
export function categoryRemaining(p: Profile, entries: Entry[], code: string) {
  const rule = byCode[code];
  if (!rule?.cap) return null;
  return Math.max(
    0,
    rule.cap - (calculateLedger(p, entries).used[rule.scope] || 0),
  );
}
export type Ledger = ReturnType<typeof calculateLedger>;
export function suggestActivities(
  p: Profile,
  l: Ledger,
  events: Opportunity[] = [],
  place = "",
) {
  const ideas: [string, number, number][] = [
    ["3.17", 10, 10],
    ["1.1", 5, 6],
    ["2.20", 10, 80],
    ["1.20", 5, 4],
    ["1.10", 5, 3],
    ["1.4", 5, 6],
    ["2.5", 5, 6],
    ["2.6", 5, 7],
    ["3.4", 10, 24],
    ["3.5", 5, 12],
    ["2.1", 10, 8],
    ["1.24", 5, 48],
    ["3.15", 30, 36],
    ["3.8", 25, 64],
    ["2.3", 10, 8],
  ];
  const now = today();
  function candidate(
    code: string,
    points: number,
    hours: number,
    event?: Opportunity,
  ) {
    const r = byCode[code],
      gap = l.deficits[r.group - 1],
      room = r.cap === null ? points : r.cap - (l.used[r.scope] || 0),
      potential = Math.min(gap, points, room, maximum(r)),
      title =
        event?.title ||
        (code === "1.1"
          ? "Sports, games or cultural activities"
          : code === "3.17"
            ? "KTU-approved skill courses including eligible NPTEL offerings"
            : r.name);
    const score =
      potential +
      (event
        ? 10 +
          Number(
            !!place && event.place.toLowerCase().includes(place.toLowerCase()),
          ) *
            8 +
          6 / (1 + (listingExpiry(event.start,event.deadline) - Date.now()) / 86400000)
        : 0);
    return { r, score, gap, title, hours, potential, event };
  }
  function branchMatchesEvent(eventBranches: string[] | undefined, branch: string) {
    if (!eventBranches?.length || eventBranches.includes("ALL")) return true;
    const b = branch.toLowerCase();
    return eventBranches.some((eb) => {
      const target = eb.toLowerCase();
      return (
        target === "all" ||
        b.includes(target) ||
        target.includes(b) ||
        (target === "cse" && /computer/.test(b)) ||
        (target === "ece" && /electronics/.test(b)) ||
        (target === "eee" && /electrical/.test(b)) ||
        (target === "me" && /mechanical/.test(b)) ||
        (target === "ce" && /\bcivil\b/.test(b))
      );
    });
  }
  return [
    ...events
      .filter(
        (e) =>
          activeEvent(e) &&
          e.start <= p.graduation &&
          e.checked <= now &&
          (e.aiAssessed || Date.parse(now) - Date.parse(e.checked) <= 30 * 86400000) &&
          (!e.semesters?.length || e.semesters.includes(p.semester)) &&
          byCode[e.code] &&
          branchMatchesEvent(e.branches, p.branch) &&
          (!e.minSemester || p.semester >= e.minSemester) &&
          (!e.maxSemester || p.semester <= e.maxSemester),
      )
      .map((e) => candidate(e.code, e.points, e.hours, e)),
    ...ideas.map(([c, n, h]) => candidate(c, n, h)),
  ]
    .filter((x) => x.potential > 0)
    .sort((a, b) => b.gap - a.gap || b.score - a.score);
}
