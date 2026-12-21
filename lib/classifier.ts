import {
  eventContext,
  societyDetails,
  reportedLevel,
  levelBasedRules,
  resolveEffectiveLevel,
} from "./event-context";
import weights from "./ktu-model.json";
import { byCode } from "./catalog";
import type { Extracted, Classification } from "./extraction";
import { levelToReach, type RegistrationReach } from "./model";
import { ktuProof, coveredByKTU, type Research } from "./research";

// Mirror sklearn's unigrams, bigrams, raw term counts, smoothed IDF and L2 normalization.
const index = new Map(weights.terms.map((term, i) => [term, i]));
const coef = Buffer.from(weights.weights, "base64");
export function predict(text: string) {
  const words = text.toLowerCase().match(/[a-z0-9]+/g) || [];
  const x = new Map<number, number>();
  function add(s: string) {
    const i = index.get(s);
    if (i !== undefined) x.set(i, (x.get(i) || 0) + weights.idf[i]);
  }
  words.forEach((w, i) => {
    add(w);
    if (i) add(words[i - 1] + " " + w);
  });
  if (!x.size) return [];
  const norm = Math.hypot(...x.values());
  const logits = weights.bias.map((bias, c) => {
    for (const [i, v] of x)
      bias += (coef.readFloatLE(4 * (c * index.size + i)) * v) / norm;
    return bias;
  });
  const z = logits.reduce((sum, v) => sum + Math.exp(v), 0);
  return logits
    .map((v, i) => ({ code: weights.classes[i], probability: Math.exp(v) / z }))
    .sort((a, b) => b.probability - a.probability)
    .slice(0, 5);
}

const festival =
  /\b(?:tech(?:nical|no)?[- ]?(?:cultural[- ]?)?fest(?:ival)?|techno[- ]?cultural(?:\s+(?:event|festival))?|techfest)\b/i;
const hack =
  /\b(?:hack[- ]?athon|smart india hackathon|SIH|KAVACH|space apps challenge|imagine cup|google solution challenge|call for code|yesist12|hack zurich)\b/i;
const nationalHost =
  /\b(?:smart india hackathon|SIH|KAVACH|ministry of (?:education|home affairs)|MoE|MHA|AICTE|government of india|national mission)\b/i;
const internationalHost =
  /\b(?:NASA|Microsoft|Google|IBM|Meta|IEEE YESIST12|AWS|Hack Zurich|Junction Finland)\b/i;
type Lookup = (e: Extracted) => Promise<Research | undefined>;
export async function classify(
  a: Extracted,
  lookup: Lookup,
  profile?: { college?: string },
) {
  a = eventContext(a);
  const context = societyDetails(a);
  const description = [
    a.title,
    a.parentEvent,
    a.certificateTitle,
    a.evidence,
    a.scopeProof,
    a.organizer,
    a.issuer,
    a.outcome,
    a.result,
    a.rank,
  ].join(" ");
  const predictions = predict(description);
  const top = predictions[0];
  const host = a.organizer + " " + a.issuer;
  const won = a.outcome === "won",
    entered =
      a.outcome === "participated" ||
      (a.outcome === "completed" && context.session);
  const ranked = won && ["First", "Second", "Third"].includes(a.rank);
  const comp = won || entered;
  const excludedWorkshop = /\b(?:workshop|webinar|seminar|sttp)\b/i.test(
    a.title + " " + a.certificateTitle,
  );
  const fest =
    comp &&
    !excludedWorkshop &&
    (festival.test(description) || a.parentType === "technical festival");
  const paper =
    comp &&
    /\bpaper\b/i.test(description) &&
    /present|paper (?:session|prize|award)/i.test(description);
  const professional =
    !!context.body &&
    !paper &&
    context.session &&
    !context.unrelated &&
    (comp || a.documentKind === "announcement");
  const hacking =
    comp &&
    hack.test(description) &&
    !/\b(?:ICFOSS|FOSS club)\b/i.test(description);
  const national = nationalHost.test(a.title + " " + host);
  const international = internationalHost.test(a.title + " " + host);
  const reported = reportedLevel(a);
  const festRule = won ? "2.2" : "2.1",
    societyRule = won ? "2.4" : "2.3";
  const eventRules = ["2.1", "2.2", "2.3", "2.4", "3.15", "3.16"];
  // Retrieve only candidates with compatible activity and outcome evidence. A high
  // model score never proves an organizer, a prize, a scope or an approval.
  const supported: string[] = [];
  const university =
    /\b(?:IIT|IIIT|NIT|central university|institution of national importance|NIRF top 100)\b/i.test(
      host + " " + a.scopeProof,
    );
  if (paper) {
    if (
      university ||
      /^(?:KTU|APJAKTU)$/i.test(a.organizer) ||
      (won && ktuProof(a.approvalProof || ""))
    )
      supported.push(won ? "2.8" : "2.7");
    if (/KTU[- ]affiliated/i.test(description))
      supported.push(won ? "2.10" : "2.9");
  }
  if (
    excludedWorkshop &&
    a.parentEvent &&
    a.parentType === "technical festival"
  )
    supported.push("2.5");
  if (
    a.outcome === "completed" &&
    /internship|clinical exposure/i.test(description) &&
    !/ICFOSS|GDC|AI workforce/i.test(description)
  ) {
    if (a.months >= 3.5 && a.end) supported.push("3.3");
    if (
      a.working >= 10 ||
      a.days >= 14 ||
      (a.date &&
        a.end &&
        Date.parse(a.end) - Date.parse(a.date) >= 13 * 86400000)
    )
      supported.push("2.20");
  }
  const sportsOrArts =
    /\b(?:sports?|games?|paintball|arts|dance|athletics|football|cricket|basketball|volleyball|chess|badminton|table tennis|painting|music|singing|drama|treasure hunt|relay)\b/i;
  const subEventSports =
    comp && sportsOrArts.test(a.title + " " + a.certificateTitle);
  if (subEventSports) {
    supported.push(
      won
        ? /\b(?:team|group|relay|paintball)\b/i.test(description)
          ? "1.3"
          : "1.2"
        : "1.1",
    );
  }
  if (hacking && ranked && national) supported.push("3.15");
  if (hacking && international && (ranked || entered)) supported.push("3.16");
  if (professional && context.technical && !subEventSports)
    supported.push(societyRule);
  if (excludedWorkshop && university && !professional && !context.unrelated)
    supported.push("2.5");
  if (fest && !subEventSports) supported.push(festRule);
  if (hacking && !international && !(ranked && national) && !fest)
    supported.push(festRule);
  if (professional && !context.technical && !supported.length)
    supported.push(societyRule);
  const invalidSociety =
    !!context.body &&
    context.unrelated &&
    !subEventSports &&
    ["2.3", "2.4", "2.5", ""].includes(a.code);
  if (invalidSociety && !supported.length) supported.push(societyRule);
  let likely = a.code;
  if (
    comp &&
    sportsOrArts.test(description) &&
    !fest &&
    !professional &&
    !hacking
  ) {
    likely = won
      ? /\b(team|group|relay|paintball)\b/i.test(description)
        ? "1.3"
        : "1.2"
      : "1.1";
  } else if (
    !supported.length &&
    top &&
    top.probability >= 0.15 &&
    (!likely || !predictions.some((p) => p.code === likely)) &&
    !eventRules.includes(top.code) &&
    byCode[top.code].kind === "fixed"
  ) {
    likely = top.code;
  }
  if (!supported.length && !eventRules.includes(likely) && likely && !hacking)
    supported.push(likely);
  if (
    !supported.length &&
    !likely &&
    top &&
    top.probability >= 0.1 &&
    !eventRules.includes(top.code) &&
    !hacking
  )
    supported.push(top.code);
  if (
    !supported.length &&
    eventRules.includes(likely) &&
    !comp &&
    !["3.15", "3.16"].includes(likely)
  )
    supported.push(likely);
  const candidates = Array.from(
    new Set([...supported, ...predictions.map((p) => p.code), a.code]),
  )
    .filter((c) => !!byCode[c])
    .slice(0, 12);
  const notes: string[] = [];
  const checks = new Map<string, Promise<Research | undefined>>();
  let best:
    | {
        code: string;
        level: string;
        research?: Research;
        subject: string;
        approval: boolean;
        quality: number;
        note: string;
      }
    | undefined;
  for (const code of [...new Set(supported)]) {
    const r = byCode[code];
    const isFest = ["2.1", "2.2"].includes(code),
      isHack = ["3.15", "3.16"].includes(code);
    const subject =
      isFest && a.parentEvent && a.levelTarget !== "activity"
        ? a.parentEvent
        : a.title;
    const printApplies = !(
      a.parentEvent &&
      !isFest &&
      (a.levelTarget === "parent" || (fest && a.levelTarget !== "activity"))
    );
    const stated =
      printApplies && (r.kind === "level" || isHack) ? reported : "";
    if (
      isHack &&
      ((stated &&
        stated !== (code === "3.15" ? "National" : "International")) ||
        (code === "3.16" && !international && !ranked && !stated && fest))
    )
      continue;
    const key = subject + (isHack ? "hack" : "event");
    if ((isHack || r.kind === "level") && !checks.has(key))
      checks.set(key, lookup({ ...a, title: subject, code }));
    const research = await checks.get(key);
    const isLevelBased = (levelBasedRules as readonly string[]).includes(code);
    const level = isLevelBased
      ? resolveEffectiveLevel(
          a,
          code,
          research,
          printApplies,
          profile?.college || "",
        )
      : research?.status === "inferred"
        ? stated || research.level
        : research?.level || stated;
    if (isHack && level !== (code === "3.15" ? "National" : "International"))
      continue;
    const approval = [
      a.approvalProof,
      a.scopeProof,
      ...(research?.sources.map((s) => s.ktuNotice) || []),
    ].some((proof) => !!proof && coveredByKTU(proof, a.title, a.parentEvent));
    let note = "",
      quality = 2;
    if ((code === "2.3" || code === "2.4") && !context.technical) {
      quality = 0;
      note =
        "Provide event material confirming the technical subject and the organizing professional body.";
    } else if (isFest && !approval) {
      note =
        "Rule " +
        code +
        " (" +
        r.name +
        ") requires evidence that KTU organized or approved " +
        subject +
        (a.parentEvent ? " and that the approval covers this activity" : "") +
        " (shared " +
        r.cap +
        "-point limit across " +
        r.scope +
        ").";
      quality = 1;
    } else if (isHack && !(code === "3.15" ? national : international)) {
      note =
        "Provide evidence that the hackathon and organizing authority meet rule " +
        code +
        ".";
      quality = 0;
    }
    if ((r.kind === "level" || isHack) && !level) quality = 0;
    if (!best || quality > best.quality)
      best = { code, level, subject, research, approval, quality, note };
    if (quality === 2) break;
  }
  if (hacking && entered && (!best || best.code === "3.15"))
    notes.push(
      "Rule 3.15 requires a prize. Participation alone does not qualify.",
    );
  if (best?.note) notes.push(best.note);
  if (!best)
    notes.push(
      "No supported numbered category yet. Provide the organizer’s event description and result.",
    );
  const code = best?.code || "";
  const level = best?.level || "";
  const classification: Classification = {
    predictions,
    candidates,
    reported,
    subject: best?.subject || a.title,
    reason: notes.join(" ").slice(0, 600),
    approval: !!best?.approval,
    authorityRequired:
      (code === "3.15" && !national) || (code === "3.16" && !international),
    technical: !!context.body && context.technical,
    collegeContext:
      !!context.body &&
      /\b(?:student branch|student chapter|SB|campus|college|university|institute|polytechnic|school of engineering)\b/i.test(
        [a.organizer, a.scopeProof, a.evidence].join(" "),
      ),
    advertised: /\b(?:KTU )?activity points?\b/i.test(a.evidence),
    disqualified: invalidSociety
      ? "Rule 2.3 requires technical participation. The documented activity is not a qualifying technical event."
      : "",
    model: "tfidf-logistic-v2",
  };
  return {
    ...a,
    code,
    level,
    registration_reach: ((level && levelToReach[level]) ||
      a.registration_reach ||
      "") as RegistrationReach | "",
    classification,
    research: best?.research,
    result: ["3.15", "3.16", "2.8", "2.10"].includes(code)
      ? won
        ? a.rank
        : "Participation"
      : byCode[code]?.kind === "level"
        ? ""
        : a.result,
  };
}
