import { z } from "zod";
import { byCode } from "./catalog";

export const eventLevels = [
  "College",
  "Zonal",
  "State",
  "National",
  "International",
] as const;
export type EventLevel = (typeof eventLevels)[number];
export const needsLevel = (code: string) =>
  byCode[code]?.kind === "level" || code === "3.15" || code === "3.16";
export const eventResearch = z
  .strictObject({
    level: z.enum(eventLevels).or(z.literal("")),
    checkedAt: z.iso.datetime(),
    model: z.string().max(100),
    searched: z.boolean(),
    status: z.enum(["authoritative", "inferred", "unconfirmed"]).optional(),
    confidence: z.enum(["low", "moderate", "high"]).optional(),
    event: z
      .object({
        name: z.string().max(160),
        organizer: z.string().max(160),
        edition: z.string().max(60),
        year: z.string().max(4),
      })
      .optional(),
    distribution: z
      .object({
        colleges: z.array(z.string().max(130)),
        districts: z.array(z.string().max(60)),
        states: z.array(z.string().max(60)),
        countries: z.array(z.string().max(60)),
      })
      .optional(),
    reason: z.string().max(320),
    sources: z
      .array(
        z.strictObject({
          url: z.url({ protocol: /^https$/ }).max(900),
          title: z.string().max(180),
          evidence: z.string().max(260),
          kind: z
            .enum(["publication", "participation", "registration"])
            .optional(),
          ktuNotice: z.string().max(400).optional(),
        }),
      )
      .max(12),
  })
  .refine(
    (r) => !r.level || (r.searched && r.sources.length > 0),
    "Missing event evidence",
  );
export type Research = z.infer<typeof eventResearch>;

export function ktuProof(s: string) {
  const text = s.replace(
    /APJ (?:Abdul Kalam Technological University|AKTU)/gi,
    "KTU",
  );
  return (
    !/\b(?:not|pending|awaiting|requested|proposed|unapproved|applied)\b/i.test(
      text,
    ) &&
    /\b(?:KTU|APJAKTU)[ -]+(?:has )?(?:approved|organi[sz]ed)|\b(?:approved|organi[sz]ed) by (?:the )?(?:KTU|APJAKTU)\b/i.test(
      text,
    )
  );
}

export function coveredByKTU(text: string, title: string, parent?: string) {
  if (!ktuProof(text)) return false;
  const proof = text.toLowerCase();
  const all =
    /\ball (?:technical )?(?:sub[- ]?)?(?:events|competitions|activities)\b/i.test(
      proof,
    );
  return !parent || (!!title && proof.includes(title.toLowerCase())) || all;
}
