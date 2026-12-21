import type { Extracted } from "./extraction";
import { eventLevels } from "./research";

const collegeAcronyms: [RegExp, string][] = [
  [/\bCECTL\b/gi, "College of Engineering Cherthala"],
  [/\bASIET\b/gi, "Adi Shankara Institute of Engineering and Technology"],
  [/\bTKMCE\b/gi, "TKM College of Engineering"],
  [/\bGECT\b/gi, "Government Engineering College Thrissur"],
  [/\bGECK\b/gi, "Government College of Engineering Kannur"],
  [/\b(?:GECBH|GECB)\b/gi, "Government Engineering College Barton Hill"],
  [/\bGECI\b/gi, "Government Engineering College Idukki"],
  [/\bGECPKD\b/gi, "Government Engineering College Palakkad"],
  [/\bGECW\b/gi, "Government Engineering College Wayanad"],
  [/\bGECC\b/gi, "Government Engineering College Kozhikode"],
  [/\bSCTCE\b/gi, "Sree Chitra Thirunal College of Engineering"],
  [/\bMACE\b/gi, "Mar Athanasius College of Engineering"],
  [/\bMITS\b/gi, "Muthoot Institute of Technology and Science"],
  [/\bRSET\b/gi, "Rajagiri School of Engineering & Technology"],
  [/\bFISAT\b/gi, "Federal Institute of Science and Technology"],
  [/\b(?:SSET|SCMS)\b/gi, "SCMS School of Engineering and Technology"],
  [/\bVJCET\b/gi, "Viswajyothi College of Engineering and Technology"],
  [/\bSJCET\b/gi, "St. Joseph's College of Engineering and Technology"],
  [/\bMBCET\b/gi, "Mar Baselios College of Engineering and Technology"],
  [/\bLBSITW\b/gi, "LBS Institute of Technology for Women"],
  [/\bLBSCEK\b/gi, "LBS College of Engineering"],
  [/\bNSSCE\b/gi, "NSS College of Engineering"],
  [/\bMEC\b/gi, "Govt. Model Engineering College"],
  [/\bRIT\b/gi, "Rajiv Gandhi Institute of Technology"],
  [/\bAJCE\b/gi, "Amal Jyothi College of Engineering"],
  [/\bTIST\b/gi, "Toc H Institute of Science & Technology"],
  [/\bCEAL\b/gi, "College of Engineering Attingal"],
  [/\bCEV\b/gi, "College of Engineering Vadakara"],
  [/\bCE\s+Kidangoor\b/gi, "College of Engineering Kidangoor"],
  [/\bCET\b/g, "College of Engineering Trivandrum"],
];

const cleanCollege = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");

export function expandCollegeAcronyms(raw: string): string {
  let out = raw.trim().replace(/[.,;:\-]+$/, "").trim();
  for (const [re, full] of collegeAcronyms) {
    if (re.test(out)) out = out.replace(re, full);
  }
  return out.replace(/\s+/g, " ").trim();
}

const pureSocietyOrBody =
  /^(?:(?:IEEE|IET|IEI|CSI|ISTE|ASME|SAE|ACM|ASCE|ISA|IETE|ASHRAE)(?:\s+(?:Kerala\s+Section|Kerala\s+Chapter|State\s+Chapter|State\s+Council|State\s+Committee|Computer\s+Society|Power\s+(?:and|&)\s+Energy\s+Society|Women\s+in\s+Engineering|Engineering\s+in\s+Medicine\s+and\s+Biology\s+Society|PES|WIE|EMBS|CS|IAS|RAS|SPS|ComSoc|Student\s+Branch(?:\s+Chapter)?|SB(?:C)?|Chapter|Affinity\s+Group|Society))*|KTU|APJAKTU|APJ\s+Abdul\s+Kalam\s+Technological\s+University|AICTE|NASA|Ministry\s+of\s+Education|Government\s+of\s+India)$/i;

const sbCollegePattern =
  /(?:IEEE|IET|IEI|CSI|ISTE|ASME|SAE|ACM|ASCE|ISA|IETE|ASHRAE)(?:[ -]+(?:Kerala|Computer\s+Society|Power\s+(?:and|&)\s+Energy\s+Society|Women\s+in\s+Engineering|Engineering\s+in\s+Medicine\s+and\s+Biology\s+Society|PES|WIE|EMBS|CS|IAS|RAS|SPS|ComSoc|Affinity\s+Group|Society))*\s*[-–:,]?\s*\b(?:Student\s+Branch(?:\s+Chapter)?|SB(?:C)?|Student\s+Chapter)\b(?:\s+Chapter)?\s*[,:\-–]?\s*(?:of\s+|at\s+)?([A-Z0-9][^\n;|\n]{1,95}?)(?=\s+(?:on|held|dated|from|during|at\s+\d|in\s+collaboration)\b|[.;|\n]|$)/i;

const explicitInstitutionPattern =
  /\b([A-Z][A-Za-z0-9.&'()\s-]{1,75}?\b(?:College\s+of\s+Engineering(?:\s+[A-Z][A-Za-z]+)?|Institute\s+of\s+(?:Engineering|Technology|Science)(?:\s+and\s+(?:Technology|Science))?|Engineering\s+College|School\s+of\s+Engineering|Polytechnic|University)\b(?:\s*,\s*[A-Z][A-Za-z]+)?)/;

function collegeFromText(raw: string): string {
  const value = raw.trim();
  if (!value) return "";
  if (pureSocietyOrBody.test(value)) return "";
  const sbMatch = value.match(sbCollegePattern);
  if (sbMatch?.[1]) {
    const tail = sbMatch[1].trim().replace(/^[,:\-–\s]+|[,:\-–\s]+$/g, "");
    if (tail && !pureSocietyOrBody.test(tail)) {
      return expandCollegeAcronyms(tail);
    }
  }
  const hasAcronym = collegeAcronyms.some(([re]) => {
    re.lastIndex = 0;
    return re.test(value);
  });
  const hasInstitutionWord =
    /\b(?:college|institute|university|campus|polytechnic|school\s+of\s+engineering|academy)\b/i.test(
      value,
    );
  if (hasAcronym || hasInstitutionWord) {
    const expanded = expandCollegeAcronyms(value);
    if (!pureSocietyOrBody.test(expanded)) return expanded;
  }
  const explicit = value.match(explicitInstitutionPattern);
  if (explicit?.[1] && !pureSocietyOrBody.test(explicit[1].trim())) {
    return expandCollegeAcronyms(explicit[1]);
  }
  return "";
}

export function resolveIssuingCollege(a: {
  issuing_college?: string;
  organizer?: string;
  issuer?: string;
  location?: string;
  evidence?: string;
  scopeProof?: string;
  certificateTitle?: string;
}): string {
  if (a.issuing_college?.trim()) {
    const direct = collegeFromText(a.issuing_college) || expandCollegeAcronyms(a.issuing_college);
    if (direct && !pureSocietyOrBody.test(direct)) return direct;
  }
  for (const source of [a.organizer, a.issuer]) {
    if (!source) continue;
    const found = collegeFromText(source);
    if (found) return found;
  }
  const narrative = [a.evidence, a.scopeProof, a.certificateTitle, a.location]
    .filter(Boolean)
    .join("\n");
  if (narrative) {
    const sbMatch = narrative.match(sbCollegePattern);
    if (sbMatch?.[1]) {
      const tail = sbMatch[1].trim().replace(/^[,:\-–\s]+|[,:\-–\s]+$/g, "");
      if (tail && !pureSocietyOrBody.test(tail)) {
        return expandCollegeAcronyms(tail);
      }
    }
    const explicit = narrative.match(explicitInstitutionPattern);
    if (explicit?.[1] && !pureSocietyOrBody.test(explicit[1].trim())) {
      return expandCollegeAcronyms(explicit[1]);
    }
    for (const [re, full] of collegeAcronyms) {
      re.lastIndex = 0;
      if (re.test(narrative)) return full;
    }
  }
  return "";
}

export function resolveEventMode(a: {
  event_mode?: string;
  title?: string;
  evidence?: string;
  scopeProof?: string;
  location?: string;
  certificateTitle?: string;
  parentEvent?: string;
}): "" | "online" | "offline" | "hybrid" {
  if (
    a.event_mode === "online" ||
    a.event_mode === "offline" ||
    a.event_mode === "hybrid"
  ) {
    return a.event_mode;
  }
  const text = [
    a.title,
    a.evidence,
    a.scopeProof,
    a.location,
    a.certificateTitle,
    a.parentEvent,
  ]
    .filter(Boolean)
    .join(" ");
  if (/\bhybrid\b/i.test(text)) return "hybrid";
  if (
    /\b(?:online|webinar|virtual|zoom|google\s+meet|ms\s+teams|microsoft\s+teams|webex|e-?learning|remote\s+session)\b/i.test(
      text,
    )
  ) {
    return "online";
  }
  if (/\b(?:offline|in[- ]person|on[- ]campus|physical\s+mode)\b/i.test(text)) {
    return "offline";
  }
  return "";
}

export function sameCollege(a: string, b: string): boolean {
  const leftRaw = expandCollegeAcronyms(a);
  const rightRaw = expandCollegeAcronyms(b);
  if (!leftRaw || !rightRaw) return false;
  const isAsiet = (s: string) =>
    /\ba[\s.]*s[\s.]*i[\s.]*e[\s.]*t\b/i.test(s) ||
    /adh?ish?ankarainstituteofengineering/.test(cleanCollege(s)) ||
    /^adh?ish?ankara(kalady)?$/.test(cleanCollege(s));
  if (isAsiet(leftRaw) && isAsiet(rightRaw)) return true;
  const left = cleanCollege(leftRaw);
  const right = cleanCollege(rightRaw);
  if (left === right) return true;
  const stripTrailingPlace = (s: string) => {
    const parts = s.split(",").map((x) => x.trim()).filter(Boolean);
    if (parts.length > 1 && parts[0].split(/\s+/).length >= 4) {
      return cleanCollege(parts[0]);
    }
    return cleanCollege(s);
  };
  return stripTrailingPlace(leftRaw) === stripTrailingPlace(rightRaw);
}

export function externalOnlineStatus(
  a: {
    issuing_college?: string;
    event_mode?: string;
    organizer?: string;
    issuer?: string;
    location?: string;
    evidence?: string;
    scopeProof?: string;
    certificateTitle?: string;
    title?: string;
    parentEvent?: string;
  },
  profileCollege = "",
) {
  const issuingCollege = resolveIssuingCollege(a);
  const eventMode = resolveEventMode(a);
  const externalCollege =
    !!profileCollege.trim() &&
    !!issuingCollege &&
    !sameCollege(issuingCollege, profileCollege);
  const isExternalOnline = externalCollege && eventMode === "online";
  return { issuingCollege, eventMode, externalCollege, isExternalOnline };
}

export const professionalBody =
  /\b(?:IEEE|IET|IEI|CSI|ISTE|ASME|SAE|ACM|ASCE|ISA|IETE|ASHRAE|professional society|Institute of Electrical and Electronics Engineers)\b/i;
const branch =
  /\b(?:IEEE|IET|IEI|CSI|ISTE|ASME|SAE|ACM|ASCE|ISA|IETE|ASHRAE)(?:[ -]+(?:Kerala Section|Computer Society|Power and Energy Society|Engineering in Medicine and Biology Society|Women in Engineering|PES|WIE|EMBS|CS|IAS|RAS|SPS|ComSoc|student branch|SB|student chapter|chapter|affinity group|society)){0,4}\b/i;
export function eventContext(a: Extracted) {
  const notes = [a.evidence, a.scopeProof, a.certificateTitle]
    .filter(Boolean)
    .join("\n");
  // Only recover bounded, labelled public fields. Never forward a free-text note.
  const named =
    notes.match(
      /(?:event(?: name)?|webinar|workshop|technical talk|competition|title)\s*(?:[:–-]|titled|on\b)\s*["“]([^"”\n]{3,100})["”]/i,
    )?.[1] ||
    notes.match(
      /(?:^|\n)(?:event(?: name)?|title)\s*[:–-]\s*([^\n,;|]{3,100}?)(?=\s+(?:organi[sz]ed|conducted|hosted|on \d)|[,;|\n]|$)/im,
    )?.[1] ||
    notes.match(
      /(?:participated in|attended|took part in)\s+(?:the\s+)?([^,;|\n]{3,90}?)\s+(?:organi[sz]ed|conducted|hosted|presented) by/i,
    )?.[1];
  const host = notes
    .match(
      /(?:organi[sz](?:ed by|er)|hosted by|conducted by|arranged by|presented by)\s*:?\s*([^\n,;|]{2,105}?(?:,\s*[A-Z0-9][^\n,;|]{1,85})?)(?=\s+(?:on|held|dated|from|during|at \d)\b|[.;|\n]|$)/i,
    )?.[1]
    ?.trim();
  const organizer =
    a.organizer.trim() ||
    host ||
    (professionalBody.test(a.issuer) ? a.issuer : "") ||
    notes.match(branch)?.[0] ||
    "";
  const issuing_college = resolveIssuingCollege({ ...a, organizer });
  const event_mode = resolveEventMode(a);
  const title =
    (!a.title ||
      /^certificate\b|^(?:technical talk|webinar|workshop)$/i.test(a.title)) &&
    named
      ? named.trim()
      : a.title;
  const years = [
    ...new Set(
      (title + " " + (a.parentEvent || "") + " " + notes).match(/\b20\d{2}\b/g),
    ),
  ];
  const eventYear =
    a.date.slice(0, 4) ||
    a.eventYear ||
    (years.length === 1 ? years[0] : "") ||
    (/^20\d{2}$/.test(a.year) ? a.year : "");
  return { ...a, title, organizer, issuing_college, event_mode, eventYear };
}
export function societyDetails(a: Extracted) {
  const actor = [
    a.organizer,
    a.evidence.match(
      /(?:organi[sz]ed|conducted|hosted|presented|co-hosted) by (?:the )?([^.,;\n]{1,105})/i,
    )?.[1],
  ]
    .filter(Boolean)
    .join(" ");
  const body =
    actor.match(branch)?.[0] || actor.match(professionalBody)?.[0] || "";
  const subject = [a.title, a.evidence, a.scopeProof].join(" ");
  const unrelated =
    /\b(?:cultural performance|cultural night|social gathering|annual general meeting|induction ceremony|membership drive|photography|dance|singing|recruitment|inauguration|fundraiser|blood donation|farewell|fun run|volunteer(?:ing)?|office bearer|chapter chair|student coordinator)\b/i.test(
      subject,
    );
  const technical =
    /\b(?:tech(?:nical|nology)?|coding|programming|algorithms?|computing|computer science|problem[- ]solving|engineering design|web development|soldering|arduino|embedded|signal processing|robotics|electronic[s]?|electrical|digital circuits?|power systems?|smart grid|energy systems?|cyber[- ]?security|software|hardware|machine learning|deep learning|data (?:science|analytics)|artificial intelligence|AI|ML|LLMs?|networks?|networking protocols|cloud computing|python|java|VLSI|IoT|CAD|PCB|blockchain|hackathon|semiconductors?|microcontrollers?|matlab|biomedical|automation|quantum computing|EV charging|circuit[s]?)\b/i.test(
      subject.replace(
        /Institute of Electrical and Electronics Engineers/gi,
        "",
      ),
    );
  const session =
    /\b(?:webinar|talk|competition|contest|seminar|quiz|workshop|symposium|conference|challenge|hackathon|session|bootcamp|lecture|event|coding|programming)\b/i.test(
      subject,
    );
  return {
    body,
    unrelated,
    technical: technical && session && !unrelated,
    session,
  };
}

export function reportedLevel(a: Extracted) {
  const text = [
    a.scopeProof,
    a.evidence,
    a.parentEvent,
    a.certificateTitle,
    a.title,
  ]
    .filter(Boolean)
    .join(" ")
    .replace(/[-–:]/g, " ");
  const found = eventLevels.filter((l) =>
    new RegExp(
      "\\b" +
        l +
        "\\s+(?:level|wide|championship|finals?|techno|tech|technical|fest|festival|competition|event|webinar|hackathon|workshop|contest|symposium|seminar|conference|round)\\b|\\b(?:event\\s+)?level\\s+" +
        l +
        "\\b",
      "i",
    ).test(text),
  );
  return found.length === 1 ? found[0] : "";
}

export const levelBasedRules = [
  "1.1",
  "1.2",
  "1.3",
  "2.1",
  "2.2",
  "2.3",
  "2.4",
] as const;

export function organizerScopeLevel(a: {
  organizer?: string;
  issuer?: string;
  parentEvent?: string;
  scopeProof?: string;
  evidence?: string;
}): "" | "College" | "State" {
  const hostText = [a.organizer, a.issuer].filter(Boolean).join(" ");
  const scopeText = [
    a.organizer,
    a.issuer,
    a.parentEvent,
    a.scopeProof,
    a.evidence,
  ]
    .filter(Boolean)
    .join(" ");
  const statewideBody =
    /\b(?:kerala\s+section|kerala\s+chapter|state\s+chapter|state\s+council|state\s+committee)\b/i;
  const ktuStandalone =
    /^(?:KTU|APJAKTU|APJ\s+Abdul\s+Kalam\s+Technological\s+University)$/i;
  const ktuOrganizer =
    /\b(?:KTU|APJAKTU|APJ\s+Abdul\s+Kalam\s+Technological\s+University)\b(?!\s*(?:-|affiliated|hub))/i;
  const sbPattern =
    /\b(?:IEEE\s*SB\b|SBC\b|student\s+branch|student\s+chapter|college\s+fest|campus\s+chapter)\b/i;
  if (
    statewideBody.test(hostText) ||
    ktuStandalone.test((a.organizer || "").trim()) ||
    ktuStandalone.test((a.issuer || "").trim()) ||
    (ktuOrganizer.test(hostText) && !sbPattern.test(hostText) && !/affiliated/i.test(hostText))
  )
    return "State";
  if (sbPattern.test(hostText)) return "College";
  if (statewideBody.test(scopeText)) return "State";
  if (sbPattern.test(scopeText)) return "College";
  return "";
}

export function resolveEffectiveLevel(
  a: {
    organizer?: string;
    issuer?: string;
    issuing_college?: string;
    event_mode?: string;
    parentEvent?: string;
    scopeProof?: string;
    evidence?: string;
    certificateTitle?: string;
    title?: string;
    location?: string;
  },
  code: string,
  research?: { level?: string; status?: string },
  applyPrint = true,
  profileCollege = "",
): string {
  const stated = applyPrint
    ? reportedLevel({
        scopeProof: a.scopeProof || "",
        evidence: a.evidence || "",
        parentEvent: a.parentEvent || "",
        certificateTitle: a.certificateTitle || "",
        title: a.title || "",
      } as Extracted)
    : "";
  const isLevelBased = (levelBasedRules as readonly string[]).includes(code);
  if (research?.status === "authoritative" && research.level)
    return research.level;
  if (stated) return stated;
  if (research?.status === "inferred" && research.level) return research.level;
  if (!isLevelBased) return "";
  const scope = organizerScopeLevel(a);
  if (scope === "State") return "State";
  if (
    ["2.3", "2.4"].includes(code) &&
    externalOnlineStatus(a, profileCollege).isExternalOnline
  ) {
    return "Zonal";
  }
  return scope || "College";
}
