import { z } from "zod";
import { byCode, version, levels } from "./catalog";
import {
  calculateLedger,
  counts,
  provisional,
  evaluateRules,
  duplicate,
  type Ledger,
} from "./engine";
import { needsLevel } from "./research";
import { levelToReach, type Profile, type Entry, type Review } from "./model";

export type Faculty = {
  designation?:string;
  name: string;
  email: string;
  college: string;
  department: string;
  number: string;
  code: string;
};
export type Advisor = Pick<
  Faculty,
  "name" | "college" | "department" | "number" | "designation"
>;
export type NoticeItem = {
  studentId: string;
  id: string;
  message: string;
  at: string;
  seen: boolean;
};
export type StudentSummary = Pick<
  Profile,
  "name" | "register" | "branch" | "semester"
> & {
  id: string;
  confirmed: number;
  pending: number;
  groups: number[];
  target: number;
  rejected: number;
  requests: { entry: Entry & { sfa: Review }; row: Ledger["rows"][number] }[];
};
export type Portal = {
  profile: Faculty;
  students: StudentSummary[];
  inbox: NoticeItem[];
};
export const userId = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,35}$/);
export const decision = z.strictObject({
  action: z.enum(["approve", "reject", "evidence"]),
  studentId: userId,
  activityId: z.uuid(),
  requestId: z.uuid(),
  reason: z.string().trim().max(1000),
  code: z.string().max(10).optional(),
  level: z.enum(["", ...levels]).optional(),
  approvalProof: z.boolean().optional(),
});
export type Decision = z.infer<typeof decision>;
export function closed(entry?: Entry) {
  return entry?.sfa?.status === "Approved" || entry?.sfa?.status === "Rejected";
}
export function requiresAdvisor(entry: Entry, status: string) {
  return (
    status === provisional ||
    (counts(status) && /\bSFA\b/i.test(byCode[entry.code]?.evidence || ""))
  );
}
export function queue(
  profile: Profile,
  entries: Entry[],
  entry: Entry,
  old?: Entry,
  legacy = false,
) {
  const base = evaluateRules(profile, entry);
  if (
    !entry.assessment ||
    !entry.files.length ||
    !(
      requiresAdvisor(entry, base.status) ||
      (old?.sfa && counts(base.status))
    ) ||
    (legacy && counts(base.status))
  )
    return;
  if (
    legacy &&
    calculateLedger(profile, entries).rows[entries.indexOf(entry)].status ===
      duplicate
  )
    return;
  entry.sfa = {
    requestId: crypto.randomUUID(),
    submittedAt: new Date().toISOString(),
    status: "Pending",
    ruleVersion: version,
    originalCode: entry.code,
    originalLevel: entry.level,
    estimated: 0,
    confirmed: 0,
    requirement:
      base.status === provisional
        ? base.reason
        : (old?.sfa
            ? "Recheck the updated submission. "
            : "The handbook calls for SFA verification. ") +
          byCode[entry.code].evidence,
  };
  const row = calculateLedger(profile, entries).rows[entries.indexOf(entry)];
  if (legacy && row.status === duplicate && !old?.sfa) {
    delete entry.sfa;
    return;
  }
  entry.sfa.estimated = row.provisional;
}
export function alternatives(e: Entry) {
  const code = e.sfa?.originalCode || e.code;
  const info = e.assessment?.classification;
  return [...new Set([code, ...(info?.candidates || [])])].filter((c) => {
    if (c === code) return true;
    const r = byCode[c];
    if (!r || r.group !== byCode[code].group || r.cap === null) return false;
    if (
      ["2.3", "2.4"].includes(c) &&
      (!info?.technical ||
        !["participated", "completed", "won"].includes(e.outcome || ""))
    )
      return false;
    if (["2.2", "2.4", "2.8", "2.10"].includes(c) && e.outcome !== "won")
      return false;
    return (
      r.kind === "level" ||
      r.kind === "fixed" ||
      Object.hasOwn(r.options, e.result)
    );
  });
}
export function needsApprovalProof(e: Entry, code: string) {
  return (
    ["1.1", "1.2", "1.3", "2.1", "2.2"].includes(code) &&
    !(e.code === code && e.approved)
  );
}
// Pure calculation used for the faculty preview and again on a fresh server ledger.
export function corrected(
  e: Entry,
  d: Decision,
  reviewer: string,
  reviewerId: string,
): Entry {
  const code = d.code || e.code,
    level = needsLevel(code) ? (d.level ?? e.level) : "";
  if (!alternatives(e).includes(code))
    throw Error("Choose an evidence-supported category.");
  if (needsLevel(code) && !levels.includes(level))
    throw Error("Confirm the scope supported by the evidence.");
  const proof = needsApprovalProof(e, code);
  if (proof && !d.approvalProof)
    throw Error("Provide evidence of KTU organization or approval.");
  if ((proof || code !== e.code || level !== e.level) && !d.reason)
    throw Error("Describe the evidence supporting the correction or approval.");
  return {
    ...e,
    code,
    level,
    registration_reach: levelToReach[level] || "",
    approved: code === e.code && e.approved,
    sfa: {
      ...e.sfa!,
      status: "Approved",
      reviewedAt: new Date().toISOString(),
      reviewer,
      reviewerId,
      approvalProof: proof,
      reason: d.reason,
      confirmed: Number.MAX_SAFE_INTEGER,
    },
  };
}
