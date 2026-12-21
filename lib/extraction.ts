import { eventLevels, eventResearch } from "./research";
import { z } from "zod";
import { codeSchema, eventModes, registrationReaches } from "./model";
const field = z.string().max(200);
export const extraction = z.strictObject({
  certificateTitle: field,
  eventYear: z
    .string()
    .regex(/^(?:20\d{2})?$/)
    .optional(),
  edition: z.string().max(30).optional(),
  eventAlias: field.optional(),
  documentKind: z.enum(["certificate", "announcement", "other", ""]).optional(),
  parentEvent: field.optional(),
  parentType: z.enum(["technical festival", "other", ""]).optional(),
  levelTarget: z.enum(["parent", "activity", ""]).optional(),
  approvalProof: z.string().max(500).optional(),
  title: field,
  holder: field,
  organizer: field,
  issuer: field,
  issuing_college: field.optional(),
  event_mode: z.enum(eventModes).or(z.literal("")).optional(),
  registration_reach: z.enum(registrationReaches).or(z.literal("")).optional(),
  outcome: z.enum(["completed", "participated", "won", "issued", "unknown"]),
  scopeProof: field,
  concerns: field,
  working: z.number().int().min(0).max(5000),
  months: z.number().min(0).max(120),
  years: z.number().min(0).max(20),
  size: z.number().int().min(0).max(1000000),
  score: z.number().min(0).max(10000000),
  year: field,
  date: z.iso.date().or(z.literal("")),
  end: z.iso.date().or(z.literal("")),
  issued: z.iso.date().or(z.literal("")),
  code: codeSchema,
  level: field,
  result: field,
  rank: field,
  location: field,
  serial: field,
  identity: field,
  qr: z.string().max(500),
  hours: z.number().min(0).max(10000),
  days: z.number().min(0).max(5000),
  confidence: z.number().min(0).max(1),
  evidence: z.string().max(800),
  missing: z.string().max(600),
  uncertain: z.boolean(),
});
export const classification = z.strictObject({
  predictions: z
    .array(
      z.object({ code: codeSchema, probability: z.number().min(0).max(1) }),
    )
    .max(5),
  candidates: z.array(codeSchema).max(12),
  reported: z.enum(eventLevels).or(z.literal("")),
  subject: field,
  reason: z.string().max(600),
  approval: z.boolean(),
  collegeContext: z.boolean().optional(),
  technical: z.boolean().optional(),
  disqualified: z.string().max(240).optional(),
  supportingLevel: z.enum(eventLevels).optional(),
  advertised: z.boolean().optional(),
  authorityRequired: z.boolean().optional(),
  model: z.string().max(80),
});
export type Classification = z.infer<typeof classification>;
export const scanResult = extraction.extend({
  classification: classification.optional(),
  research: eventResearch.optional(),
  references: z.array(z.string().max(500)).max(12),
  authority: z.enum(["unconfirmed", "confirmed", "conflict"]),
});
export type ScanResult = z.infer<typeof scanResult>;
export type Extracted = z.infer<typeof extraction>;
