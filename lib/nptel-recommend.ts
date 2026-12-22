import { z } from "zod";
import { calculateLedger, categoryRemaining, clean } from "./engine";
import { groqManager, hasGroqKey } from "./groq-manager";
import { getCurriculumContext, type CurriculumProfile } from "./ktu-curriculum";
import type { Entry, Opportunity, Profile } from "./model";
import {
  evaluateNptelEligibility,
  nptelCoursePhase,
  type NptelCourse,
  type NptelRecommendation,
  type NptelTrackingRecord,
} from "./nptel";

const groqRankSchema = z.object({
  ranked: z
    .array(
      z.object({
        id: z.string().min(1).max(80),
        reason: z.string().min(8).max(280),
      }),
    )
    .max(30),
});

function tokenOverlap(haystack: string, phrases: string[]): string[] {
  const lower = " " + haystack.toLowerCase().replace(/[^a-z0-9+/ ]+/g, " ") + " ";
  const hits: string[] = [];
  for (const p of phrases) {
    const k = p.toLowerCase().trim();
    if (!k) continue;
    if (lower.includes(" " + k + " ") || (k.length >= 4 && lower.includes(k))) {
      hits.push(p);
    }
  }
  return Array.from(new Set(hits));
}

export function scoreNptelCourse(
  course: NptelCourse,
  profile: Profile,
  curriculum: CurriculumProfile,
  entries: Entry[],
  events: Opportunity[],
  completedCourseIds: Set<string>,
  remainingRuleCap: number,
  remainingGroupCap: number,
): NptelRecommendation {
  const text = [
    course.title,
    course.discipline,
    course.domain,
    course.description,
    course.intendedAudience,
    course.prerequisites,
  ].join(" ");
  const titleAndDesc = [course.title, course.domain, course.description].join(" ");

  // 1. Branch relevance (35%)
  const discMatched = curriculum.disciplines.some((d) =>
    course.discipline.toLowerCase().includes(d.toLowerCase().split(" ")[0]),
  );
  const branchDisciplineExact = curriculum.disciplines.some((d) =>
    course.discipline.toLowerCase().includes(d.toLowerCase()),
  );
  const keywordHits = tokenOverlap(titleAndDesc, curriculum.coreKeywords);
  const subjectHits = tokenOverlap(titleAndDesc, [
    ...curriculum.currentSubjects,
    ...curriculum.upcomingSubjects,
  ]);
  const audienceHits = tokenOverlap(
    course.intendedAudience || "",
    [curriculum.branchCode, curriculum.branchLabel, ...curriculum.disciplines],
  );
  let branchScore = 15;
  if (branchDisciplineExact) branchScore += 42;
  else if (discMatched) branchScore += 28;
  branchScore += Math.min(30, keywordHits.length * 10);
  branchScore += Math.min(18, subjectHits.length * 9);
  if (audienceHits.length) branchScore += 10;
  // Slightly downweight totally foreign core disciplines unless cross-branch keywords match
  if (
    !discMatched &&
    keywordHits.length === 0 &&
    course.discipline &&
    !/multidisciplinary|management|humanities|mathematics|computer|basic/i.test(
      course.discipline,
    )
  ) {
    branchScore = Math.max(5, branchScore - 10);
  }
  branchScore = Math.min(100, branchScore);

  // 2. Semester & prerequisite suitability (30%)
  const sem = curriculum.semester;
  const level = (course.level || "").toUpperCase();
  const weeks = course.durationWeeks || 0;
  let semesterScore = 50;

  if (sem <= 2) {
    if (level.includes("UG") && !level.startsWith("PG")) semesterScore += 22;
    else if (level === "PG") semesterScore -= 30;
    if (
      /\b(?:introduction|fundamentals|basics|foundation|programming in|joy of computing|problem solving|principles of|essential)\b/i.test(
        course.title,
      )
    ) {
      semesterScore += 22;
    }
    if (weeks === 4 || weeks === 8) semesterScore += 10;
    if (
      curriculum.advancedPenaltyKeywords.some((k) =>
        text.toLowerCase().includes(k),
      )
    ) {
      semesterScore -= 28;
    }
  } else if (sem <= 4) {
    if (level.includes("UG")) semesterScore += 18;
    else if (level === "PG") semesterScore -= 18;
    if (weeks === 8 || weeks === 12) semesterScore += 10;
    if (
      tokenOverlap(course.title, curriculum.currentSubjects).length > 0 ||
      tokenOverlap(course.title, curriculum.coreKeywords).length > 0
    ) {
      semesterScore += 20;
    }
  } else if (sem <= 6) {
    if (level.includes("UG/PG") || level.includes("UG")) semesterScore += 16;
    if (weeks >= 8) semesterScore += 12;
    if (tokenOverlap(titleAndDesc, curriculum.currentSubjects).length > 0) {
      semesterScore += 20;
    }
    if (
      /\b(?:basics|elementary)\b/i.test(course.title) &&
      keywordHits.length === 0
    ) {
      semesterScore -= 12;
    }
  } else {
    if (level.includes("PG") || level.includes("UG/PG")) semesterScore += 20;
    if (weeks >= 8) semesterScore += 10;
    if (
      tokenOverlap(titleAndDesc, [
        ...curriculum.currentSubjects,
        ...curriculum.careerTopics,
      ]).length > 0
    ) {
      semesterScore += 20;
    }
    if (
      /\b(?:advanced|design|research|architecture|optimization|smart|deep learning|industry|vlsi|5g|systems)\b/i.test(
        course.title,
      )
    ) {
      semesterScore += 12;
    }
  }

  // Prerequisite alignment
  const prereqText = course.prerequisites.trim();
  if (prereqText) {
    if (/none|nil|no prereq|basic|first year|high school|10\+2/i.test(prereqText)) {
      semesterScore += sem <= 4 ? 10 : 4;
    } else {
      const studiedPrereqHits = tokenOverlap(prereqText, [
        ...curriculum.studiedSubjects,
        ...curriculum.currentSubjects,
      ]);
      if (studiedPrereqHits.length) semesterScore += 12;
      else if (sem <= 2) semesterScore -= 20;
    }
  }
  semesterScore = Math.max(0, Math.min(100, semesterScore));

  // 3. KTU activity point eligibility (20%)
  const eligibility = evaluateNptelEligibility(course, profile, entries, events);
  const alreadySaved =
    completedCourseIds.has(course.id) ||
    entries.some(
      (e) => e.code === "3.17" && clean(e.title) === clean(course.title),
    );
  let eligibilityScore = 30;
  if (alreadySaved) {
    eligibilityScore = 0;
  } else if (eligibility.approvedListMatched) {
    eligibilityScore = remainingRuleCap > 0 && remainingGroupCap > 0 ? 100 : 50;
  } else if (remainingRuleCap > 0 && remainingGroupCap > 0) {
    eligibilityScore = weeks >= 12 ? 75 : weeks >= 8 ? 65 : 50;
  } else {
    eligibilityScore = 25;
  }

  // 4. Enrollment availability (10%)
  const phase = nptelCoursePhase(course);
  const enrollmentScore = phase.isEnrollmentOpen
    ? phase.isClosingSoon
      ? 95
      : 100
    : phase.isUpcoming
      ? 70
      : phase.isOngoing
        ? 35
        : 0;

  // 5. Career relevance (5%)
  const careerHits = tokenOverlap(titleAndDesc, curriculum.careerTopics);
  let careerScore = 30 + Math.min(50, careerHits.length * 25);
  if (course.domain) careerScore += 20;
  careerScore = Math.min(100, careerScore);

  let score = Math.round(
    0.35 * branchScore +
      0.3 * semesterScore +
      0.2 * eligibilityScore +
      0.1 * enrollmentScore +
      0.05 * careerScore,
  );
  if (alreadySaved) score = Math.min(score, 20);
  if (phase.status === "Closed") score = Math.min(score, 15);

  const branchRelevanceLabel =
    branchScore >= 75
      ? `High · S${curriculum.semester} ${curriculum.branchCode}`
      : branchScore >= 45
        ? `Aligned · ${curriculum.branchCode}`
        : "Elective / Multidisciplinary";

  const matchedSubjects = Array.from(
    new Set([...subjectHits, ...keywordHits, ...careerHits]),
  ).slice(0, 4);

  const subjectSummary = matchedSubjects.length
    ? matchedSubjects.slice(0, 2).join(" & ")
    : course.discipline || curriculum.branchLabel;
  const reason = `Recommended for S${curriculum.semester} ${curriculum.branchCode} because it covers ${subjectSummary} aligned with KTU 2024 ${curriculum.difficultyTarget.toLowerCase()} coursework${
    remainingGroupCap > 0
      ? ` (${eligibility.approvedListMatched ? `up to ${eligibility.potentialPoints} Group III pts` : "Group III Rule 3.17 · check KTU approved list"})`
      : ""
  }.`;

  return {
    courseId: course.id,
    score,
    branchScore,
    semesterScore,
    eligibilityScore,
    enrollmentScore,
    careerScore,
    branchRelevanceLabel,
    difficultyBand: curriculum.difficultyTarget,
    reason,
    aiRanked: false,
    matchedSubjects,
  };
}

export async function generateNptelRecommendations(
  courses: NptelCourse[],
  profile: Profile,
  entries: Entry[],
  events: Opportunity[],
  tracking: NptelTrackingRecord[],
  useGroq = true,
): Promise<NptelRecommendation[]> {
  const curriculum = getCurriculumContext(profile.branch, profile.semester);
  const ledger = calculateLedger(profile, entries);
  const remainingGroupCap = ledger.deficits[2] ?? 0;
  const remainingRuleCap = categoryRemaining(profile, entries, "3.17") ?? 40;
  const completedIds = new Set(
    tracking
      .filter((t) => t.status === "Completed" || t.status === "Certificate Uploaded")
      .map((t) => t.courseId),
  );

  const scored = courses
    .map((course) =>
      scoreNptelCourse(
        course,
        profile,
        curriculum,
        entries,
        events,
        completedIds,
        remainingRuleCap,
        remainingGroupCap,
      ),
    )
    .sort((a, b) => b.score - a.score);

  if (!useGroq || !hasGroqKey() || scored.length === 0) {
    return scored;
  }

  const byId = new Map(courses.map((c) => [c.id, c]));
  const topCandidates = scored
    .filter((r) => {
      const c = byId.get(r.courseId);
      return c && nptelCoursePhase(c).status !== "Closed";
    })
    .slice(0, 20);
  if (!topCandidates.length) return scored;

  try {
    const promptPayload = {
      student: {
        branch: curriculum.branchLabel,
        branchCode: curriculum.branchCode,
        semester: `S${curriculum.semester}`,
        difficultyTarget: curriculum.difficultyTarget,
        studiedSubjects: curriculum.studiedSubjects,
        currentSubjects: curriculum.currentSubjects,
        upcomingSubjects: curriculum.upcomingSubjects,
        remainingGroup3Points: remainingGroupCap,
        remainingRule317Cap: remainingRuleCap,
        completedActivitiesCount: entries.length,
      },
      weights: {
        branchRelevance: "35%",
        semesterAndPrerequisites: "30%",
        ktuActivityPointEligibility: "20%",
        enrollmentAvailability: "10%",
        careerRelevance: "5%",
      },
      candidates: topCandidates.map((r) => {
        const c = byId.get(r.courseId)!;
        const el = evaluateNptelEligibility(c, profile, entries, events);
        return {
          id: c.id,
          title: c.title,
          discipline: c.discipline,
          institute: c.institute,
          duration: c.durationLabel,
          level: c.level,
          prerequisites: c.prerequisites.slice(0, 180),
          enrollmentStatus: nptelCoursePhase(c).status,
          eligibilityLabel: el.eligibilityLabel,
          baseScore: r.score,
          matchedTopics: r.matchedSubjects,
        };
      }),
    };
    const res = await groqManager.chat(
      {
        messages: [
          {
            role: "user",
            content:
              "Rank ONLY the supplied NPTEL candidate courses for this KTU 2024 student and write a short 1-sentence personalized reason referencing their semester, branch, curriculum subjects or prerequisites, and Rule 3.17 Group III points status. Return JSON ONLY: {\"ranked\":[{\"id\":\"...\",\"reason\":\"...\"}]}. Never invent new courses, dates, fees, or numeric KTU point values beyond what is in eligibilityLabel.\n" +
              JSON.stringify(promptPayload),
          },
        ],
        response_format: { type: "json_object" },
        max_completion_tokens: 1800,
        temperature: 0.1,
      },
      {
        task: "text",
        timeoutMs: 15000,
        cacheKey: `nptel:${curriculum.branchCode}:S${curriculum.semester}:${remainingGroupCap}:${remainingRuleCap}:${topCandidates.map((c) => c.courseId).join(",")}`,
      },
    );
    const text = res.choices?.[0]?.message?.content?.trim() || "";
    const parsed = groqRankSchema.safeParse(JSON.parse(text));
    if (!parsed.success) return scored;

    const validIds = new Set(topCandidates.map((c) => c.courseId));
    const aiMap = new Map<string, { rankIdx: number; reason: string }>();
    parsed.data.ranked.forEach((item, idx) => {
      if (validIds.has(item.id) && !aiMap.has(item.id)) {
        aiMap.set(item.id, { rankIdx: idx, reason: item.reason });
      }
    });
    if (!aiMap.size) return scored;

    return scored
      .map((rec) => {
        const ai = aiMap.get(rec.courseId);
        if (!ai) return rec;
        // Blend Groq order gently (±6 pts) so strong curriculum guardrails still hold
        const rankBoost = Math.max(0, 6 - Math.floor(ai.rankIdx / 3));
        return {
          ...rec,
          score: Math.min(100, rec.score + rankBoost),
          reason: ai.reason,
          aiRanked: true,
        };
      })
      .sort((a, b) => b.score - a.score);
  } catch {
    return scored;
  }
}
