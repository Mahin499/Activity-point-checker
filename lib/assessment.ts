import {
  reportedLevel,
  societyDetails,
  eventContext,
  levelBasedRules,
  resolveEffectiveLevel,
  resolveIssuingCollege,
  resolveEventMode,
} from "./event-context";
import { normalize } from "./participation";
import { coveredByKTU, needsLevel } from "./research";
import { byCode } from "./catalog";
import { approvalCodes, checkCourse, clean, inputs, winners } from "./engine";
import type { ScanResult } from "./extraction";
import {
  levelToReach,
  reachToLevel,
  type Claim,
  type Entry,
  type Opportunity,
  type Profile,
} from "./model";

function ocrNorm(s: string) {
  return clean(s)
    .replace(/0/g, "o")
    .replace(/[1l]/g, "i")
    .replace(/5/g, "s")
    .replace(/8/g, "b");
}
function editDistance(a: string, b: string) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const next = prev[j];
      prev[j] =
        a[i - 1] === b[j - 1] ? diag : 1 + Math.min(diag, prev[j], prev[j - 1]);
      diag = next;
    }
  }
  return prev[b.length];
}
function nameTokens(s: string) {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/^(mr|mrs|ms|miss|dr|shri|smt|kum)\.?\s+/, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .sort()
    .join(" ");
}
function isAcronymMatch(a: string, b: string) {
  const tokens = (s: string) =>
    s
      .normalize("NFKC")
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w && !["of", "and", "the", "for", "in"].includes(w));
  const ta = tokens(a),
    tb = tokens(b);
  return (
    (ta.length >= 3 && ta.map((w) => w[0]).join("") === clean(b)) ||
    (tb.length >= 3 && tb.map((w) => w[0]).join("") === clean(a))
  );
}
export function isOcrCorrection(
  key: string,
  original: string,
  edited: string,
  evidenceText: string,
) {
  const left = clean(original),
    right = clean(edited);
  if (left === right) return true;
  if (key === "holder") {
    if (nameTokens(original) === nameTokens(edited)) return true;
    if (!left) return !!right && clean(evidenceText).includes(right);
    const maxLen = Math.max(left.length, right.length);
    if (maxLen < 4) return false;
    return (
      editDistance(ocrNorm(original), ocrNorm(edited)) <= (maxLen >= 10 ? 3 : 2)
    );
  }
  if (key === "serial" || key === "location") return true;
  if (key === "title" || key === "parentEvent") {
    if (!left || (!!right && clean(evidenceText).includes(right))) return true;
    const maxLen = Math.max(left.length, right.length);
    return (
      editDistance(ocrNorm(original), ocrNorm(edited)) <=
      Math.max(3, Math.floor(maxLen * 0.35))
    );
  }
  if (key === "organizer" || key === "issuer" || key === "issuing_college") {
    if (
      !left ||
      (!!right && clean(evidenceText).includes(right)) ||
      isAcronymMatch(original, edited)
    )
      return true;
    const maxLen = Math.max(left.length, right.length);
    return (
      editDistance(ocrNorm(original), ocrNorm(edited)) <=
      Math.max(2, Math.floor(maxLen * 0.3))
    );
  }
  if (key === "identity" || key === "year") {
    return (
      !left ||
      (!!right && clean(evidenceText).includes(right)) ||
      editDistance(left, right) <= 2
    );
  }
  return false;
}

function referenceRisk(raw: string) {
  if (!/^[a-z][\w+.-]*:/i.test(raw)) return false;
  try {
    const u = new URL(raw);
    return (
      !["https:", "http:"].includes(u.protocol) ||
      !!u.username ||
      !!u.password ||
      /(^|\.)(localhost|local)$|^\d+\.\d+\.\d+\.\d+$|^\[|xn--/i.test(u.hostname)
    );
  } catch {
    return true;
  }
}
const amounts = [
  "working",
  "days",
  "hours",
  "months",
  "years",
  "size",
  "score",
] as const;
const facts = [
  "holder",
  "title",
  "organizer",
  "issuer",
  "date",
  "end",
  "issued",
  "code",
  "result",
  "rank",
  "level",
  "identity",
  "year",
  "serial",
  "outcome",
] as const;

// One submission is one activity. Supporting evidence can fill blanks only when linked.
function collect(
  docs: ScanResult[],
  overrides?: { title?: string; parentEvent?: string; organizer?: string },
  profileCollege = "",
) {
  const primary = { ...docs[0] };
  const baseEvidence = [
    primary.evidence,
    primary.scopeProof,
    primary.certificateTitle,
    primary.parentEvent,
  ]
    .filter(Boolean)
    .join(" ");
  if (
    overrides?.title &&
    isOcrCorrection("title", primary.title, overrides.title, baseEvidence)
  )
    primary.title = overrides.title;
  if (
    overrides?.parentEvent &&
    isOcrCorrection(
      "parentEvent",
      primary.parentEvent || "",
      overrides.parentEvent,
      baseEvidence,
    )
  )
    primary.parentEvent = overrides.parentEvent;
  if (
    overrides?.organizer &&
    isOcrCorrection(
      "organizer",
      primary.organizer,
      overrides.organizer,
      baseEvidence,
    )
  )
    primary.organizer = overrides.organizer;
  primary.issuing_college = resolveIssuingCollege(primary);
  primary.event_mode = resolveEventMode(primary);
  const flags: string[] = [],
    missing: string[] = [];
  const references = [...new Set(docs.flatMap((d) => d.references))];
  const nonempty = (s: string) => s && s !== "unknown";
  const same = (a: string, b: string) => !!clean(a) && clean(a) === clean(b);
  for (const d of docs) {
    if (d.concerns) flags.push(d.concerns);
    if (d.authority === "conflict")
      flags.push(
        "Document details conflict with an authoritative issuer record.",
      );
    if (d !== docs[0]) {
      const parent = primary.parentEvent;
      const year = eventContext(primary).eventYear,
        otherYear = eventContext(d).eventYear;
      const editionOf = (x: ScanResult) =>
        x.edition || x.title.match(/\b\d{1,2}\.\d{1,2}\b/)?.[0];
      const edition = editionOf(primary),
        otherEdition = editionOf(d);
      if (
        (year && otherYear && year !== otherYear) ||
        (edition && otherEdition && edition !== otherEdition)
      ) {
        missing.push(
          "The supporting document is for a different event edition.",
        );
        continue;
      }
      if (
        !d.holder &&
        parent &&
        primary.classification &&
        ["2.1", "2.2"].includes(primary.code) &&
        (same(parent, d.title) ||
          same(parent, d.parentEvent || "") ||
          (!!d.title &&
            isOcrCorrection("parentEvent", parent, d.title, "") &&
            parent.match(/\d+/g)?.join() === d.title.match(/\d+/g)?.join())) &&
        (same(primary.organizer, d.organizer) ||
          /^(?:KTU|APJAKTU)$/i.test(d.issuer)) &&
        (d.date === primary.date || /\d{2}/.test(parent)) &&
        coveredByKTU(d.approvalProof || "", primary.title, parent)
      ) {
        primary.classification = { ...primary.classification, approval: true };
        continue;
      }
      if (d.documentKind === "announcement") {
        const sameEdition =
          (year && year === otherYear) || (edition && edition === otherEdition);
        const host = normalize(primary.organizer);
        const sameHost =
          host &&
          (normalize(d.organizer) === host ||
            (host.length >= 5 &&
              (" " + normalize(d.organizer + " " + d.evidence) + " ").includes(
                " " + host + " ",
              )));
        if (
          !primary.classification ||
          !same(primary.title, d.title) ||
          !sameEdition ||
          !sameHost
        ) {
          missing.push(
            "Attach a notice naming this event, organizer and edition or year.",
          );
          continue;
        }
        const context = societyDetails({
          ...primary,
          organizer: primary.organizer + " " + d.organizer,
          evidence: primary.evidence + " " + d.evidence,
        });
        const supportingLevel = reportedLevel(d);
        const info = { ...primary.classification };
        if (supportingLevel) {
          if (
            [info.supportingLevel, info.reported].some(
              (l) => l && l !== supportingLevel,
            )
          )
            missing.push(
              "Conflicting levels on the documents. Attach an organizer clarification.",
            );
          info.supportingLevel = supportingLevel;
        }
        if (
          context.body &&
          context.technical &&
          !info.disqualified &&
          ["", "2.3", "2.4", "2.5"].includes(primary.code) &&
          ["participated", "won", "completed"].includes(primary.outcome)
        ) {
          primary.code = primary.outcome === "won" ? "2.4" : "2.3";
          info.technical = true;
          info.collegeContext ||= d.classification?.collegeContext;
          info.reason = "";
        }
        info.advertised ||= /activity points?/i.test(d.evidence);
        primary.classification = info;
        if (
          d.research?.level &&
          (!primary.research?.level || d.research.status === "authoritative")
        )
          primary.research = d.research;
        continue;
      }
      if (primary.holder && d.holder && !same(primary.holder, d.holder))
        flags.push("Different certificate holders across attachments.");
      if (
        !(
          same(primary.title, d.title) && same(primary.organizer, d.organizer)
        ) &&
        !(same(primary.serial, d.serial) && same(primary.issuer, d.issuer)) &&
        !(
          same(primary.identity, d.identity) &&
          same(primary.organizer, d.organizer)
        )
      ) {
        missing.push(
          "Use supporting documents for this same activity. Submit unrelated certificates separately.",
        );
        continue;
      }
      for (const k of facts) {
        if (
          !d.holder &&
          [
            "holder",
            "serial",
            "outcome",
            "issuer",
            "issued",
            "rank",
            "result",
          ].includes(k)
        )
          continue;
        if (!nonempty(primary[k])) Object.assign(primary, { [k]: d[k] });
        else if (
          nonempty(d[k]) &&
          !["issuer", "serial", "issued"].includes(k) &&
          !same(primary[k], d[k])
        )
          flags.push("Conflicting " + k + " across attachments.");
      }
      for (const k of amounts) {
        if (!primary[k]) primary[k] = d[k];
        else if (d[k] && d[k] !== primary[k])
          flags.push("Conflicting " + k + " across attachments.");
      }
      primary.scopeProof ||= d.scopeProof;
      if (
        primary.classification &&
        d.classification?.approval &&
        (!primary.parentEvent ||
          coveredByKTU(
            d.approvalProof || d.scopeProof,
            primary.title,
            primary.parentEvent,
          ))
      )
        primary.classification = { ...primary.classification, approval: true };
      if (d.research?.level && !primary.research?.level)
        primary.research = d.research;
      else if (
        d.research?.level &&
        d.research.level !== primary.research?.level
      )
        flags.push("Conflicting public evidence about event scope.");
    }
  }
  if (references.some(referenceRisk))
    flags.push("Unusual or unsafe verification address. No link was opened.");
  if (
    primary.classification &&
    !primary.classification.approval &&
    primary.research?.sources.some(
      (s) =>
        !!s.ktuNotice &&
        coveredByKTU(s.ktuNotice, primary.title, primary.parentEvent),
    )
  )
    primary.classification = { ...primary.classification, approval: true };
  if (needsLevel(primary.code)) {
    const stated =
      primary.classification?.reported &&
      (primary.levelTarget !== "parent" ||
        ["2.1", "2.2"].includes(primary.code))
        ? primary.classification.reported
        : "";
    const supporting = primary.classification?.supportingLevel;
    const confirmed =
      primary.research?.status === "authoritative" &&
      primary.research.sources.length
        ? primary.research.level
        : "";
    if (
      (stated || supporting) &&
      confirmed &&
      (stated || supporting) !== confirmed &&
      !(
        primary.levelTarget === "parent" &&
        primary.parentEvent !== primary.classification?.subject
      )
    )
      missing.push(
        "Reported and independently researched levels disagree. Attach an organizer clarification.",
      );
    const isLevelBased = (levelBasedRules as readonly string[]).includes(
      primary.code,
    );
    primary.level =
      confirmed ||
      stated ||
      supporting ||
      (primary.research?.status === "inferred" &&
      primary.research.sources.length
        ? primary.research.level
        : "") ||
      (isLevelBased
        ? resolveEffectiveLevel(
            primary,
            primary.code,
            primary.research,
            false,
            profileCollege,
          )
        : "");
    primary.registration_reach =
      (primary.level && levelToReach[primary.level]) ||
      primary.registration_reach ||
      "";
    if (["3.15", "3.16"].includes(primary.code)) {
      if (primary.outcome === "won" && primary.rank)
        primary.result = primary.rank;
      if (primary.outcome === "participated") primary.result = "Participation";
    }
  } else {
    primary.level = "";
    primary.registration_reach = "";
  }
  return { primary, flags, missing, references };
}

export function fillFromScans(
  base: Claim,
  docs: ScanResult[],
  events: Opportunity[],
  profile?: Pick<Profile, "college">,
): Claim {
  if (!docs.length) return base;
  const { primary: a, references } = collect(
    docs,
    undefined,
    profile?.college || "",
  );
  const claim = { ...base };
  for (const k of facts) claim[k] = a[k];
  if (a.parentEvent !== undefined) claim.parentEvent = a.parentEvent;
  claim.issuing_college = a.issuing_college || "";
  claim.event_mode = a.event_mode || "";
  claim.registration_reach =
    (claim.level && levelToReach[claim.level]) || a.registration_reach || "";
  for (const k of amounts) claim[k] = a[k] || undefined;
  claim.qr = references[0] || "";
  claim.location = a.location;
  claim.notes = docs
    .map((d) => d.evidence)
    .filter(Boolean)
    .join("\n")
    .slice(0, 2500);
  claim.proof = !!a.evidence && a.outcome !== "unknown";
  claim.uncertain = false;
  claim.approved = ["1.1", "1.2", "1.3", "2.1", "2.2"].includes(a.code)
    ? !!a.classification?.approval
    : needsLevel(a.code)
      ? !!a.level
      : !!a.scopeProof;
  if (a.date && a.end && a.end >= a.date && !claim.days && inputs(claim).days) {
    claim.days = 1 + (Date.parse(a.end) - Date.parse(a.date)) / 86400000;
  }
  if (a.code === "3.17") {
    const list = events.find(
      (x) =>
        x.code === a.code &&
        x.list &&
        clean(x.organizer) === clean(a.organizer) &&
        clean(x.title) === clean(a.title) &&
        x.hours === a.hours,
    );
    claim.approved = !!list;
    claim.approval = list?.list || "";
  }
  return claim;
}

// The server supplies scans from its own content-bound cache. Request JSON never supplies an assessment.
export function assess(
  claim: Claim,
  docs: ScanResult[],
  events: Opportunity[],
  profile?: Pick<Profile, "college">,
): Entry {
  const { assessment: ignored, ...fields } = claim as Entry;
  void ignored;
  if (!docs.length || docs.length !== fields.files.length)
    return { ...fields, proof: false, approved: false, uncertain: true };
  const rawExpected = fillFromScans(fields, docs, events, profile);
  const {
    primary: a,
    flags,
    missing,
    references,
  } = collect(
    docs,
    {
      title: fields.title,
      parentEvent: fields.parentEvent,
      organizer: fields.organizer,
    },
    profile?.college || "",
  );
  const expected = fillFromScans(
    fields,
    [
      {
        ...docs[0],
        title: a.title,
        parentEvent: a.parentEvent,
        organizer: a.organizer,
        issuing_college: fields.issuing_college || a.issuing_college,
        event_mode: fields.event_mode || a.event_mode,
        classification: a.classification,
      },
      ...docs.slice(1),
    ],
    events,
    profile,
  );

  const activeCode = fields.code || a.code;
  const codeAllowed = fields.code === a.code;
  if (!codeAllowed)
    missing.push(
      "Run the AI check with evidence supporting the selected rule.",
    );
  if (["2.3", "2.4"].includes(activeCode)) {
    if (!a.classification?.technical)
      missing.push(
        "Show the technical subject and organizing professional society.",
      );
    if (!["participated", "won", "completed"].includes(a.outcome))
      missing.push("Provide proof of technical event participation.");
  }
  const activeRule = byCode[activeCode];
  const isLevelBased = (levelBasedRules as readonly string[]).includes(
    activeCode,
  );
  const effectiveIssuingCollege =
    fields.issuing_college?.trim() ||
    a.issuing_college ||
    resolveIssuingCollege({
      ...fields,
      evidence: a.evidence,
      scopeProof: a.scopeProof,
    });
  const effectiveEventMode =
    fields.event_mode ||
    a.event_mode ||
    resolveEventMode({
      ...fields,
      evidence: a.evidence,
      scopeProof: a.scopeProof,
    });
  const baselineLevel = isLevelBased
    ? resolveEffectiveLevel(
        {
          ...a,
          issuing_college: effectiveIssuingCollege,
          event_mode: effectiveEventMode,
        },
        activeCode,
        a.research,
        true,
        profile?.college || "",
      )
    : needsLevel(activeCode)
      ? a.level
      : "";
  const requestedLevel =
    fields.level ||
    (fields.registration_reach ? reachToLevel[fields.registration_reach] : "");
  const activeLevel = needsLevel(activeCode)
    ? requestedLevel || baselineLevel
    : "";
  const activeReach = needsLevel(activeCode)
    ? (activeLevel && levelToReach[activeLevel]) ||
      fields.registration_reach ||
      ""
    : "";
  const activeApproved = expected.approved;
  if (
    (activeCode === "3.15" || activeCode === "3.16") &&
    a.classification?.authorityRequired
  )
    missing.push(
      "Provide proof of the eligible hackathon organizing authority.",
    );
  if (!activeCode && a.classification?.reason)
    missing.push(a.classification.reason);
  if (!a.issuer && !fields.issuer)
    missing.push("Provide a document naming the issuer.");
  if (!a.title && !fields.title) missing.push("Activity name is missing.");
  if (!a.evidence || a.outcome === "unknown")
    missing.push(
      "Provide evidence of participation, completion or achievement.",
    );
  if (a.confidence < 0.6)
    missing.push("Provide a clearer scan of the original.");
  if (a.uncertain && !a.missing && !activeLevel && !a.classification?.technical)
    missing.push("The activity or issuer could not be reliably identified.");
  if (
    a.missing &&
    !/^(none|n\/?a|unknown|-|nothing)\.?$/i.test(a.missing.trim())
  ) {
    const required = a.missing
      .split(/[,;\n]/)
      .filter(
        (x) =>
          x.trim() &&
          !/\b(qr|qr[- ]?code|serial|certificate (id|number)|verification (url|link|code)|authentication (url|link|code)|venue|location)\b/i.test(
            x,
          ),
      )
      .filter(
        (x) =>
          activeCode === "1.5" ||
          !/\b(?:certificate\s+)?(?:issue\s*date|date\s+of\s+issue|issued\s+date|issuing\s+date|date\s+issued)\b/i.test(
            x,
          ),
      )
      .filter((x) => !/\b(level|scope)\b/i.test(x))
      .filter(
        (x) =>
          !["2.1", "2.2"].includes(activeCode) ||
          !/\bktu\s*(?:approval|organization|organisation|authorization|authorisation)\b/i.test(
            x,
          ),
      )
      .filter(
        (x) => winners.includes(activeCode) || !/\b(rank|prize)\b/i.test(x),
      )
      .filter(
        (x) =>
          !/(duration|days|hours)/i.test(x) ||
          !(
            (activeCode === "2.20" &&
              ((expected.days || 0) >= 14 || a.working >= 10)) ||
            (!inputs(expected).hours &&
              !inputs(expected).days &&
              !inputs(expected).months)
          ),
      );
    if (required.length && a.uncertain && docs.length === 1)
      missing.push(required.join(", "));
  }
  if (!a.holder && !fields.holder)
    missing.push("Provide the certificate holder’s name.");
  if (
    winners.includes(activeCode) &&
    a.result !== "Participation" &&
    a.outcome !== "won"
  )
    missing.push("Provide the award or winning rank.");
  if (activeCode === "2.20" && a.outcome !== "completed")
    missing.push("Provide a host certificate showing internship completion.");
  if (
    approvalCodes.includes(activeCode) &&
    !activeApproved &&
    !needsLevel(activeCode)
  )
    missing.push(
      activeCode === "3.17"
        ? "This course must match a published KTU approval list."
        : "Include official scope or approval evidence.",
    );

  const evidenceBlob = [
    a.evidence,
    a.scopeProof,
    a.certificateTitle,
    a.parentEvent,
    ...docs.map((d) => d.evidence),
  ]
    .filter(Boolean)
    .join(" ");

  const rawChanges = [
    ...facts.filter((k) => !(isLevelBased && k === "level")),
    ...amounts,
    "qr",
    "approval",
    "parentEvent",
  ].filter(
    (k) =>
      String(fields[k as keyof Claim] ?? "").trim() !==
      String(rawExpected[k as keyof Claim] ?? "").trim(),
  );

  const ocrEditableKeys = new Set([
    "title",
    "parentEvent",
    "organizer",
    "issuer",
    "issuing_college",
    "holder",
    "serial",
    "location",
    "identity",
    "year",
  ]);
  const unapprovedEdits = rawChanges.filter((k) => {
    if (
      ocrEditableKeys.has(k) &&
      isOcrCorrection(
        k,
        String(expected[k as keyof Claim] ?? ""),
        String(fields[k as keyof Claim] ?? ""),
        evidenceBlob,
      )
    )
      return false;
    return true;
  });

  if (unapprovedEdits.length)
    missing.push(
      "These edits need supporting documentation: " +
        unapprovedEdits.join(", ") +
        ".",
    );
  const issuerVerified = a.authority === "confirmed" && !rawChanges.length;
  const referenceNote = issuerVerified
    ? "Matched the issuer’s authoritative record."
    : references.length
      ? "Reference found. No matching authoritative confirmation."
      : "No QR or verification link detected.";

  const classification = a.classification
    ? (() => {
        const subject =
          ["2.1", "2.2"].includes(activeCode) &&
          (fields.parentEvent || a.parentEvent) &&
          a.levelTarget !== "activity"
            ? fields.parentEvent || a.parentEvent || fields.title
            : a.classification.subject || fields.title;
        let reason = a.classification.reason;
        const mismatchedRule =
          activeCode !== a.code ||
          (activeCode !== "3.15" && /\b3\.15\b/.test(reason));
        if (["2.1", "2.2"].includes(activeCode) && activeRule) {
          reason = a.classification.approval
            ? `Rule ${activeCode} (${activeRule.name}) KTU approval requirements satisfied (shared ${activeRule.cap}-point limit across ${activeRule.scope}).`
            : `Rule ${activeCode} (${activeRule.name}) requires evidence that KTU organized or approved ${subject}${fields.parentEvent || a.parentEvent ? " and that the approval covers this activity" : ""} (shared ${activeRule.cap}-point limit across ${activeRule.scope}).`;
        } else if (mismatchedRule && activeRule) {
          reason = `Rule ${activeCode} (${activeRule.name}): ${activeRule.evidence}`;
        }
        return {
          ...a.classification,
          subject,
          reason,
          authorityRequired:
            activeCode === "3.15" || activeCode === "3.16"
              ? a.classification.authorityRequired
              : false,
        };
      })()
    : undefined;

  return checkCourse(
    {
      ...fields,
      issuing_college: effectiveIssuingCollege,
      event_mode: effectiveEventMode,
      registration_reach: activeReach,
      level: activeLevel,
      proof: expected.proof,
      approved: activeApproved,
      uncertain: false,
      assessment: {
        version: 6,
        missing,
        flags,
        issuerVerified,
        referenceNote,
        issuing_college: effectiveIssuingCollege,
        event_mode: effectiveEventMode,
        registration_reach: activeReach,
        levelConfirmed: !!(
          a.research?.status === "authoritative" &&
          a.research.searched &&
          a.research.sources.length &&
          a.research.level &&
          a.research.level === activeLevel
        ),
        research: a.research,
        classification,
        parentEvent: fields.parentEvent || a.parentEvent,
        festivalWorkshop:
          a.parentType === "technical festival" ||
          /college fest|tech ?fest/i.test(a.title + " " + a.scopeProof),
      },
    },
    events,
  );
}
