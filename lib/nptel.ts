import { z } from "zod";
import { byCode } from "./catalog";
import {
  calculateLedger,
  categoryRemaining,
  clean,
  counts,
  provisional,
} from "./engine";
import { today, type Entry, type Opportunity, type Profile } from "./model";

import type { CurriculumProfile } from "./ktu-curriculum";

export const nptelTrackingStatuses = [
  "Interested",
  "Enrolled",
  "In Progress",
  "Completed",
  "Certificate Uploaded",
] as const;
export type NptelTrackingStatus = (typeof nptelTrackingStatuses)[number];

export const nptelStatuses = [
  "Enrollment Open",
  "Upcoming",
  "Ongoing",
  "Closed",
] as const;
export type NptelCourseStatus = (typeof nptelStatuses)[number];

export const nptelCourseSchema = z.object({
  id: z.string().min(3).max(80),
  code: z.string().max(80),
  title: z.string().min(1).max(300),
  description: z.string().max(3000),
  discipline: z.string().max(400),
  domain: z.string().max(300),
  institute: z.string().max(200),
  coordinatingInstitute: z.string().max(200),
  instructor: z.string().max(400),
  durationWeeks: z.number().int().min(0).max(52),
  durationLabel: z.string().max(40),
  courseType: z.string().max(40),
  semester: z.string().max(80),
  startDate: z.string().max(20),
  endDate: z.string().max(20),
  enrollmentStartDate: z.string().max(20),
  enrollmentEndDate: z.string().max(20),
  examRegistrationStartDate: z.string().max(20),
  examRegistrationEndDate: z.string().max(20),
  examDate: z.string().max(20),
  level: z.string().max(40),
  coreOrElective: z.string().max(40),
  prerequisites: z.string().max(1000),
  intendedAudience: z.string().max(1000),
  certificationRequirements: z.string().max(1200),
  examFee: z.string().max(120),
  credits: z.number().min(0).max(20),
  registrationUrl: z.string().max(500),
  catalogUrl: z.string().max(500),
  lastVerifiedAt: z.string().max(60),
  detailsLoaded: z.boolean(),
});
export type NptelCourse = z.infer<typeof nptelCourseSchema>;

export const nptelTrackingRecordSchema = z.object({
  courseId: z.string().min(3).max(80),
  status: z.enum(nptelTrackingStatuses),
  studentReported: z.boolean(),
  certificateEntryId: z.string().max(80).optional(),
  updatedAt: z.string().max(60),
});
export type NptelTrackingRecord = z.infer<typeof nptelTrackingRecordSchema>;

export const nptelSyncLogSchema = z.object({
  id: z.string().max(80),
  status: z.enum(["ok", "partial", "error"]),
  syncedAt: z.string().max(60),
  semester: z.string().max(80),
  sourcesChecked: z.array(z.string().max(300)),
  courseCount: z.number().int().min(0),
  upcomingCount: z.number().int().min(0),
  openCount: z.number().int().min(0),
  error: z.string().max(500).optional(),
});
export type NptelSyncLog = z.infer<typeof nptelSyncLogSchema>;

export const nptelReminderSchema = z.object({
  id: z.string().max(120),
  courseId: z.string().max(80),
  courseTitle: z.string().max(300),
  kind: z.enum([
    "enrollment_deadline",
    "course_start",
    "exam_registration_deadline",
    "exam_date",
    "certificate_submission",
  ]),
  dueDate: z.string().max(20),
  message: z.string().max(400),
  dismissed: z.boolean(),
});
export type NptelReminder = z.infer<typeof nptelReminderSchema>;

export type NptelEligibility = {
  group: number;
  groupRoman: "I" | "II" | "III";
  ruleCode: "3.17";
  ruleName: string;
  approvedListMatched: boolean;
  approvedListVersion: string;
  potentialPoints: number | null;
  eligibilityLabel: string;
  earnedPoints: number;
  pendingSfaPoints: number;
  confirmedSfaPoints: number;
  remainingRuleCap: number;
  remainingGroupCap: number;
  minimumDurationNote: string;
  certificationRequirements: string;
  examRequirement: string;
  sfaRequired: boolean;
};

export type NptelRecommendation = {
  courseId: string;
  score: number;
  branchScore: number;
  semesterScore: number;
  eligibilityScore: number;
  enrollmentScore: number;
  careerScore: number;
  branchRelevanceLabel: string;
  difficultyBand: "Foundational" | "Core" | "Intermediate" | "Advanced";
  reason: string;
  aiRanked: boolean;
  matchedSubjects: string[];
};

export function daysBetween(laterIso: string, earlierIso: string): number {
  if (!laterIso || !earlierIso) return Number.POSITIVE_INFINITY;
  const a = Date.parse(laterIso + "T00:00:00Z");
  const b = Date.parse(earlierIso + "T00:00:00Z");
  if (!Number.isFinite(a) || !Number.isFinite(b)) return Number.POSITIVE_INFINITY;
  return Math.round((a - b) / 86400000);
}

export function nptelCoursePhase(course: NptelCourse, now = today()) {
  const start = course.startDate;
  const end = course.endDate;
  const enrollStart = course.enrollmentStartDate;
  const enrollEnd = course.enrollmentEndDate;
  const examDate = course.examDate;

  const isEnrollmentOpen =
    !!enrollEnd &&
    enrollEnd >= now &&
    (!enrollStart || enrollStart <= now);
  const isUpcoming = !!start && start > now;
  const isOngoing = !!start && start <= now && (!end || end >= now);
  const isCompleted = !!end && end < now;
  const isExpired =
    (!!end && end < now && (!examDate || examDate < now)) ||
    (!isEnrollmentOpen && !isUpcoming && !isOngoing);
  const daysToEnrollDeadline = enrollEnd ? daysBetween(enrollEnd, now) : Infinity;
  const isClosingSoon =
    isEnrollmentOpen && daysToEnrollDeadline >= 0 && daysToEnrollDeadline <= 14;

  const status: NptelCourseStatus = isEnrollmentOpen
    ? "Enrollment Open"
    : isUpcoming
      ? "Upcoming"
      : isOngoing
        ? "Ongoing"
        : "Closed";

  return {
    status,
    isEnrollmentOpen,
    isUpcoming,
    isOngoing,
    isCompleted,
    isExpired,
    isClosingSoon,
    daysToEnrollDeadline,
  };
}

export function evaluateNptelEligibility(
  course: NptelCourse,
  profile: Profile,
  entries: Entry[],
  events: Opportunity[],
): NptelEligibility {
  const rule = byCode["3.17"];
  const ledger = calculateLedger(profile, entries);
  const remainingRuleCap =
    categoryRemaining(profile, entries, "3.17") ?? rule.cap ?? 40;
  const remainingGroupCap = ledger.deficits[2] ?? 0;

  const courseKey = clean(course.title);
  const matchedEvent = events.find(
    (ev) =>
      ev.code === "3.17" &&
      !!ev.list &&
      (clean(ev.title) === courseKey ||
        (courseKey.length >= 6 &&
          (clean(ev.title).includes(courseKey) ||
            courseKey.includes(clean(ev.title))))),
  );

  let earnedPoints = 0;
  let pendingSfaPoints = 0;
  let confirmedSfaPoints = 0;
  entries.forEach((entry, i) => {
    if (entry.code !== "3.17") return;
    const entryKey = clean(entry.title);
    const sameCourse =
      entryKey === courseKey ||
      (courseKey.length >= 6 &&
        (entryKey.includes(courseKey) || courseKey.includes(entryKey)));
    if (!sameCourse) return;
    const row = ledger.rows[i];
    if (!row) return;
    if (entry.sfa?.status === "Approved") {
      confirmedSfaPoints += row.points;
      earnedPoints += row.points;
    } else if (counts(row.status)) {
      earnedPoints += row.points;
      if (entry.sfa?.status === "Pending") pendingSfaPoints += row.points;
    } else if (row.status === provisional || entry.sfa?.status === "Pending") {
      pendingSfaPoints += row.provisional || row.raw;
    }
  });

  const approvedListMatched = !!matchedEvent;
  const potentialPoints =
    approvedListMatched && matchedEvent.hours > 0
      ? Math.min(matchedEvent.points || matchedEvent.hours, remainingRuleCap)
      : null;

  const eligibilityLabel = approvedListMatched
    ? `Up to ${potentialPoints ?? 0} pts (KTU list ${matchedEvent.list})`
    : "Eligibility not confirmed";

  return {
    group: 3,
    groupRoman: "III",
    ruleCode: "3.17",
    ruleName: rule.name,
    approvedListMatched,
    approvedListVersion: matchedEvent?.list || "",
    potentialPoints,
    eligibilityLabel,
    earnedPoints,
    pendingSfaPoints,
    confirmedSfaPoints,
    remainingRuleCap,
    remainingGroupCap,
    minimumDurationNote: course.durationLabel
      ? `${course.durationLabel} (${course.credits ? course.credits + " credits · " : ""}1 pt per KTU-approved hour; duration must appear on certificate)`
      : "Certificate must state completed duration in hours/weeks",
    certificationRequirements:
      course.certificationRequirements ||
      "Free to learn; certificate requires registering for the proctored NPTEL exam, meeting assignment + exam cutoffs, and matching KTU's published approved skilling list.",
    examRequirement: course.examDate
      ? `Proctored exam on ${course.examDate}${course.examFee ? ` (${course.examFee})` : ""}`
      : "Proctored NPTEL certification exam required for certificate",
    sfaRequired: true,
  };
}

export function buildStudentNptelReminders(
  coursesById: Map<string, NptelCourse>,
  tracking: NptelTrackingRecord[],
  dismissedIds: Set<string>,
  now = today(),
): NptelReminder[] {
  const reminders: NptelReminder[] = [];
  for (const t of tracking) {
    const course = coursesById.get(t.courseId);
    if (!course) continue;
    if (t.status === "Certificate Uploaded") continue;

    if (
      (t.status === "Interested" || t.status === "Enrolled") &&
      course.enrollmentEndDate
    ) {
      const d = daysBetween(course.enrollmentEndDate, now);
      if (d >= 0 && d <= 14) {
        const id = `enroll:${course.id}:${course.enrollmentEndDate}`;
        reminders.push({
          id,
          courseId: course.id,
          courseTitle: course.title,
          kind: "enrollment_deadline",
          dueDate: course.enrollmentEndDate,
          message: `${course.title}: enrollment closes ${d === 0 ? "today" : `in ${d} day${d === 1 ? "" : "s"}`} (${course.enrollmentEndDate}). Student-reported tracking.`,
          dismissed: dismissedIds.has(id),
        });
      }
    }

    if (
      (t.status === "Interested" || t.status === "Enrolled") &&
      course.startDate
    ) {
      const d = daysBetween(course.startDate, now);
      if (d >= -1 && d <= 7) {
        const id = `start:${course.id}:${course.startDate}`;
        reminders.push({
          id,
          courseId: course.id,
          courseTitle: course.title,
          kind: "course_start",
          dueDate: course.startDate,
          message: `${course.title} starts ${d <= 0 ? "now" : `in ${d} day${d === 1 ? "" : "s"}`} (${course.startDate}).`,
          dismissed: dismissedIds.has(id),
        });
      }
    }

    if (
      (t.status === "Enrolled" || t.status === "In Progress") &&
      course.examRegistrationEndDate
    ) {
      const d = daysBetween(course.examRegistrationEndDate, now);
      if (d >= 0 && d <= 14) {
        const id = `examreg:${course.id}:${course.examRegistrationEndDate}`;
        reminders.push({
          id,
          courseId: course.id,
          courseTitle: course.title,
          kind: "exam_registration_deadline",
          dueDate: course.examRegistrationEndDate,
          message: `${course.title}: exam registration deadline is ${course.examRegistrationEndDate} (${d} day${d === 1 ? "" : "s"} left).`,
          dismissed: dismissedIds.has(id),
        });
      }
    }

    if (
      (t.status === "Enrolled" || t.status === "In Progress") &&
      course.examDate
    ) {
      const d = daysBetween(course.examDate, now);
      if (d >= 0 && d <= 14) {
        const id = `exam:${course.id}:${course.examDate}`;
        reminders.push({
          id,
          courseId: course.id,
          courseTitle: course.title,
          kind: "exam_date",
          dueDate: course.examDate,
          message: `${course.title}: proctored exam is scheduled on ${course.examDate}.`,
          dismissed: dismissedIds.has(id),
        });
      }
    }

    if (
      t.status === "Completed" ||
      (t.status === "In Progress" && !!course.endDate && course.endDate < now)
    ) {
      const id = `cert:${course.id}`;
      reminders.push({
        id,
        courseId: course.id,
        courseTitle: course.title,
        kind: "certificate_submission",
        dueDate: course.endDate || now,
        message: `${course.title}: upload your completion certificate for AI check and SFA verification (Rule 3.17).`,
        dismissed: dismissedIds.has(id),
      });
    }
  }
  return reminders.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

export type NptelViewData = {
  courses: NptelCourse[];
  recommendations: NptelRecommendation[];
  topThree: Array<{
    course: NptelCourse;
    recommendation: NptelRecommendation;
    eligibility: NptelEligibility;
  }>;
  eligibilities: Record<string, NptelEligibility>;
  bookmarks: string[];
  tracking: NptelTrackingRecord[];
  reminders: NptelReminder[];
  sync: NptelSyncLog | null;
  curriculum: CurriculumProfile;
  aiAvailable: boolean;
};

export type NptelDetailResponse = {
  course: NptelCourse;
  eligibility: NptelEligibility;
  recommendation?: NptelRecommendation;
  phase: ReturnType<typeof nptelCoursePhase>;
};
