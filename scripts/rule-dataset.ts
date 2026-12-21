import { readFileSync } from "node:fs";
import { rules, bands, levels, version } from "../lib/catalog";

const duration: Record<string, string> = {
  "1.6": "Two days",
  "1.7": "Up to one week, distinct from the two-day tier",
  "1.9": "At least five days per semester",
  "1.11": "Two completed years",
  "1.12": "100 hours",
  "1.17": "At least ten days and 50 hours",
  "1.19": "One year and minimum parade attendance for the attendance route",
  "1.20": "At least half a day",
  "2.5": "Full time, outside college festivals",
  "2.11": "At least two academic years",
  "2.14": "At least six days",
  "2.15": "One academic year minimum",
  "2.16": "One academic year minimum",
  "2.17": "One academic year minimum",
  "2.18": "One academic year minimum",
  "2.19":
    "One academic year, two days per workshop or 15 days per project or internship",
  "2.20": "At least two weeks or ten working days",
  "3.1":
    "S5 or S6. ASIET maximum six calendar days including up to four working days",
  "3.3": "At least 3.5 months with start and end dates",
  "3.7": "Six months for the internship option",
  "3.17": "Completed hours on the approved list",
};
const prizes: Record<string, string> = {
  "1.2": "Top three individual",
  "1.3": "Top three team",
  "1.13": "First or second",
  "2.2": "Winner proof",
  "2.4": "First, second or third",
  "2.8": "First, second or third",
  "2.10": "First, second or third",
  "3.2": "Best in class",
  "3.15": "First, second or third",
  "3.16":
    "First, second or third for prize tiers. Participation also eligible.",
};
const examples = new Map(
  readFileSync("ml/train.psv", "utf8")
    .trim()
    .split(/\r?\n/)
    .slice(1)
    .map((line) => {
      const [code, ...items] = line.split("|");
      return [code, items] as const;
    }),
);
const participation = ["1.1", "2.1", "2.3", "2.6", "2.7", "2.9"];
const specificLevels: Record<string, string[]> = {
  "1.13": ["State"],
  "1.15": ["State", "National"],
  "1.16": ["National"],
  "1.18": ["National", "International"],
  "1.20": ["College"],
  "3.15": ["National"],
  "3.16": ["International"],
};
export const dataset = rules.map((r) => {
  const code = r.code,
    synonyms = examples.get(code);
  if (!synonyms) throw Error("Missing examples " + code);
  const keywords = [
    ...new Set(
      [r.name, ...synonyms]
        .join(" ")
        .toLowerCase()
        .match(/[a-z0-9]{3,}/g),
    ),
  ].filter(
    (t) =>
      ![
        "the",
        "and",
        "for",
        "from",
        "issued",
        "under",
        "with",
        "one",
        "certificate",
        "per",
      ].includes(t),
  );
  return {
    ...r,
    version,
    keywords,
    synonyms,
    description: r.name + ". " + r.evidence,
    eventLevels: r.kind === "level" ? levels : specificLevels[code] || [],
    status:
      code === "3.16"
        ? ["participated", "won"]
        : prizes[code]
          ? ["won"]
          : participation.includes(code)
            ? ["participated"]
            : ["documented achievement"],
    prizeRequirement: prizes[code] || null,
    durationRequirement: duration[code] || null,
    eligibility: [
      r.evidence,
      r.repeat,
      "During programme only. Count highest achievement once.",
    ],
    documentaryEvidence: r.evidence,
    ...(code === "3.1"
      ? { additionalSource: "ASIET IV guidelines pp. 1–2, printed group III" }
      : {}),
    ...(r.kind === "test"
      ? {
          bands: Object.fromEntries(
            Object.entries(bands).filter(([k]) => k in r.options),
          ),
          thresholdPoints: [30, 25, 20],
          ...(code === "2.22" ? { gateAir: [5000, 15000] } : {}),
        }
      : {}),
  };
});
