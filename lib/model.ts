import type { Classification } from "./extraction";
import type { Research } from "./research";
import { z } from "zod";
import { byCode } from "./catalog";
const short = z.string().trim().max(200),
  required = short.min(1),
  date = z.iso.date(),
  optionalDate = date.or(z.literal("")),
  sem = z.int().min(1).max(12);
export const programmes = ["B.Tech", "B.Des", "BBA", "BCA"] as const;
export const semesterLimit = (programme: string) =>
  programme === "B.Tech" ? 8 : 12;
const profileFields = z
  .object({
    name: required,
    register: required,
    college: required,
    branch: required,
    programme: z.enum(programmes),
    scheme: z.literal("2024"),
    category: z.enum(["Regular", "Lateral entry", "PwD"]),
    admission: date,
    email: z.email().optional(),
    graduation: date,
    semester: sem,
    alerts: z.boolean(),
  })
  .refine((p) => p.semester <= semesterLimit(p.programme), {
    path: ["semester"],
    message: "Select S1 through S8 for B.Tech.",
  })
  .refine((p) => p.admission < p.graduation, "Check programme dates");
export type Profile = z.infer<typeof profileFields> & {
  admissionYear?: number;
};
export const profileSchema = profileFields.transform((p): Profile => ({
  ...p,
  admissionYear: Number(p.admission.slice(0, 4)),
}));
export const initial: Profile = {
  name: "",
  register: "",
  college: "",
  branch: "",
  programme: "B.Tech",
  scheme: "2024",
  category: "Regular",
  semester: 1,
  admission: "",
  graduation: "",
  alerts: true,
};
export const codeSchema = short.refine(
  (x) => !x || Object.hasOwn(byCode, x),
  "Unknown rule",
);
export const fileSchema = z.object({
  id: z.uuid(),
  name: required,
  type: z.enum(["image/jpeg", "image/png", "application/pdf"]),
  hash: z.string().regex(/^[a-f0-9]{64}$/),
  url: z.string().max(1000).optional(),
});
export type Attachment = z.infer<typeof fileSchema>;
const count = z.number().min(0).max(10000000).optional();
export const eventModes = ["online", "offline", "hybrid"] as const;
export type EventMode = (typeof eventModes)[number];
export const registrationReaches = [
  "own_college",
  "multi_college_zonal",
  "all_kerala_state",
  "national",
  "international",
] as const;
export type RegistrationReach = (typeof registrationReaches)[number];
export const reachLabels: Record<RegistrationReach, string> = {
  own_college: "Own college (College)",
  multi_college_zonal: "Multi-college / Zonal (Zonal)",
  all_kerala_state: "All-Kerala (State)",
  national: "National (National)",
  international: "International (International)",
};
export const reachToLevel: Record<
  RegistrationReach,
  "College" | "Zonal" | "State" | "National" | "International"
> = {
  own_college: "College",
  multi_college_zonal: "Zonal",
  all_kerala_state: "State",
  national: "National",
  international: "International",
};
export const levelToReach: Record<string, RegistrationReach | ""> = {
  College: "own_college",
  Zonal: "multi_college_zonal",
  State: "all_kerala_state",
  National: "national",
  International: "international",
};
export const claimSchema = z.object({
  id: z.uuid(),
  title: required,
  parentEvent: short.optional(),
  organizer: short,
  issuer: short.optional(),
  issuing_college: short.optional(),
  event_mode: z.enum(eventModes).or(z.literal("")).optional(),
  registration_reach: z.enum(registrationReaches).or(z.literal("")).optional(),
  outcome: short.optional(),
  date: optionalDate,
  end: optionalDate,
  issued: optionalDate,
  semester: sem,
  code: codeSchema,
  level: short,
  result: short,
  rank: short,
  holder: short,
  serial: short,
  identity: short,
  location: short,
  qr: z.string().max(500),
  notes: z.string().max(2500),
  approval: short,
  proof: z.boolean(),
  approved: z.boolean(),
  uncertain: z.boolean(),
  days: count,
  working: count,
  hours: count,
  months: count,
  years: count,
  size: count,
  score: count,
  year: short,
  files: z.array(fileSchema).max(6),
});
export type Claim = z.infer<typeof claimSchema>;
export function blank(semester: number): Claim {
  return {
    id: crypto.randomUUID(),
    title: "",
    organizer: "",
    date: "",
    end: "",
    issued: "",
    semester,
    code: "",
    level: "",
    result: "",
    rank: "",
    holder: "",
    serial: "",
    identity: "",
    location: "",
    qr: "",
    notes: "",
    approval: "",
    proof: false,
    approved: false,
    uncertain: false,
    year: "",
    files: [],
  };
}
export type Assessment = {
  version?: number;
  research?: Research;
  levelConfirmed?: boolean;
  classification?: Classification;
  parentEvent?: string;
  issuing_college?: string;
  event_mode?: EventMode | "";
  registration_reach?: RegistrationReach | "";
  festivalWorkshop?: boolean;
  before?: number | null;
  after?: number | null;
  missing: string[];
  flags: string[];
  issuerVerified: boolean;
  referenceNote: string;
};
export type Review = {
  requestId: string;
  submittedAt: string;
  status: "Pending" | "Evidence requested" | "Approved" | "Rejected";
  ruleVersion: string;
  originalCode: string;
  originalLevel: string;
  estimated: number;
  confirmed: number;
  requirement: string;
  reason?: string;
  reviewedAt?: string;
  reviewer?: string;
  reviewerId?: string;
  approvalProof?: boolean;
};
export type Entry = Claim & { assessment?: Assessment; sfa?: Review };
const https = z.url({ protocol: /^https$/ }).max(800);
export const eventCategoryTags = [
  "Workshop",
  "Hackathon",
  "Webinar",
  "Internship",
  "Technical competition",
  "Professional society activity",
  "Other eligible categories",
] as const;
export type EventCategoryTag = (typeof eventCategoryTags)[number];
export const eventSchema = z.object({
  id: z.uuid(),
  title: required,
  organizer: required,
  code: codeSchema.refine(Boolean),
  points: z.int().positive().max(40),
  place: required,
  mode: z.enum(["Online", "Offline", "Hybrid", "Unspecified"]),
  fee: short,
  source: https.or(z.literal("")),
  link: https.or(z.literal("")),
  deadline: optionalDate.or(z.iso.datetime({offset:true,local:true})),
  eventTime: short.optional(),
  level: short.optional(),
  semesters: z.array(sem).max(12).optional(),
  expiresAt: z.iso.datetime().optional(),
  expired: z.boolean().optional(),
  poster: z.string().max(65000).regex(/^data:image\/webp;base64,[\w+/]+=*$/).optional(),
  start: date,
  checked: date,
  conditions: required,
  list: short,
  hours: z.number().positive().max(10000),
  district: short,
  aiAssessed: z.boolean().optional(),
  categoryTag: z.enum(eventCategoryTags).optional(),
  branches: z.array(short).max(25).optional(),
  minSemester: sem.optional(),
  maxSemester: sem.optional(),
  banner: https.optional(),
  sources: z.array(z.object({ title: short, url: https })).max(6).optional(),
  assessmentStatus: z.enum(["GREEN", "AMBER", "RED"]).optional(),
  verificationNote: short.optional(),
}).refine(e => e.aiAssessed || !!(e.link && e.source && e.deadline), "Include the registration URL, source and deadline.");
export type Opportunity = z.infer<typeof eventSchema>;
export type Plan = Record<string, "Planned" | "Applied" | "Completed">;
export type Notice = {
  id: string;
  message: string;
  activity_id: string | null;
  opportunity_id: string | null;
  seen: boolean;
};
export type State = {
  notices: Notice[];
  profile: Profile | null;
  entries: Entry[];
  plan: Plan;
  events: Opportunity[];
  revision: number;
};
export const empty: State = {
  notices: [],
  profile: null,
  entries: [],
  plan: {},
  events: [],
  revision: 0,
};
export function today() {
  return new Date(Date.now() + 19800000).toISOString().slice(0, 10);
}
export const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("profile"), profile: profileSchema }),
  z.object({ action: z.literal("save"), claim: claimSchema }),
  z.object({ action: z.literal("delete"), id: z.uuid() }),
  z.object({
    action: z.literal("plan"),
    id: z.uuid(),
    status: z.enum(["Planned", "Applied", "Completed", ""]),
  }),

  z.object({ action: z.literal("publish"), event: eventSchema }),
  z.object({ action: z.literal("withdraw"), id: z.uuid() }),
]);
export type Command = z.infer<typeof command>;
export function update(state: State, c: Command): State {
  const next = { ...state, revision: state.revision + 1 };
  if (c.action === "profile") next.profile = c.profile;
  if (c.action === "save")
    next.entries = [
      c.claim,
      ...state.entries.filter((e) => e.id !== c.claim.id),
    ];
  if (c.action === "delete")
    next.entries = state.entries.filter((e) => e.id !== c.id);
  if (c.action === "plan") {
    next.plan = { ...state.plan };
    if (c.status) next.plan[c.id] = c.status;
    else delete next.plan[c.id];
  }
  return next;
}

export function needsReassessment(entry: Entry) {
  const a = entry.assessment;
  return !!(
    !entry.sfa && entry.files.length &&
    a &&
    (a.version !== 6 || (a.research && a.research.status !== "authoritative"))
  );
}
