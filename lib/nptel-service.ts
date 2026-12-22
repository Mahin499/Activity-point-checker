import { randomUUID } from "node:crypto";
import { calculateLedger, categoryRemaining } from "./engine";
import { hasGroqKey } from "./groq-manager";
import { getCurriculumContext } from "./ktu-curriculum";
import {
  buildStudentNptelReminders,
  evaluateNptelEligibility,
  nptelCoursePhase,
  type NptelCourse,
  type NptelEligibility,
  type NptelSyncLog,
} from "./nptel";
import { generateNptelRecommendations } from "./nptel-recommend";
import {
  readCourseDetail,
  readCourseDetailsMap,
  readDismissedReminders,
  readLatestSyncLog,
  readNptelCatalog,
  readStudentBookmarks,
  readStudentRecommendations,
  readStudentTracking,
  recommendationSignature,
  writeCourseDetail,
  writeNptelCatalog,
  writeStudentRecommendations,
  writeSyncLog,
} from "./nptel-store";
import { enrichNptelCourse, syncOfficialNptelCourses } from "./nptel-sync";
import { Problem, type PointUpDB } from "./pointup-db";

let activeSync: Promise<NptelSyncLog> | null = null;
const DAY_MS = 86400000;

export async function runNptelSync(
  db: PointUpDB,
  enrichIds: string[] = [],
): Promise<{
  ok: boolean;
  sync: NptelSyncLog;
  courses: NptelCourse[];
  error?: string;
}> {
  if (!activeSync) {
    activeSync = (async () => {
      const existing = await readNptelCatalog(db).catch(() => [] as NptelCourse[]);
      const prevDetails = await readCourseDetailsMap(
        db,
        existing.filter((c) => c.detailsLoaded).map((c) => c.id),
      ).catch(() => new Map<string, NptelCourse>());
      try {
        const result = await syncOfficialNptelCourses({
          enrichTopIds: enrichIds,
          existingDetails: prevDetails,
        });
        const syncedAt = new Date().toISOString();
        await writeNptelCatalog(db, result.courses, result.semester, syncedAt);
        for (const c of result.courses) {
          if (c.detailsLoaded) await writeCourseDetail(db, c).catch(() => {});
        }
        const upcomingCount = result.courses.filter(
          (c) => nptelCoursePhase(c).isUpcoming,
        ).length;
        const openCount = result.courses.filter(
          (c) => nptelCoursePhase(c).isEnrollmentOpen,
        ).length;
        const log: NptelSyncLog = {
          id: randomUUID(),
          status: result.status,
          syncedAt,
          semester: result.semester,
          sourcesChecked: result.sourcesChecked,
          courseCount: result.courses.length,
          upcomingCount,
          openCount,
          ...(result.error ? { error: result.error.slice(0, 480) } : {}),
        };
        await writeSyncLog(db, log);
        return log;
      } catch (err) {
        const prevLog = await readLatestSyncLog(db).catch(() => null);
        const failLog: NptelSyncLog = {
          id: randomUUID(),
          status: "error",
          syncedAt: new Date().toISOString(),
          semester: prevLog?.semester || "",
          sourcesChecked: [
            "https://nptel.ac.in/semester",
            "https://nptel.ac.in/courses",
            "https://onlinecourses.nptel.ac.in/e-learning",
          ],
          courseCount: existing.length,
          upcomingCount: existing.filter((c) => nptelCoursePhase(c).isUpcoming)
            .length,
          openCount: existing.filter((c) => nptelCoursePhase(c).isEnrollmentOpen)
            .length,
          error: (err as Error).message.slice(0, 480),
        };
        await writeSyncLog(db, failLog).catch(() => {});
        return failLog;
      } finally {
        activeSync = null;
      }
    })();
  }
  const sync = await activeSync;
  const courses = await readNptelCatalog(db);
  return {
    ok: sync.status !== "error",
    sync,
    courses,
    ...(sync.status === "error" ? { error: sync.error } : {}),
  };
}

export async function getStudentNptelView(
  db: PointUpDB,
  uid: string,
  options?: { forceAi?: boolean; skipAutoSync?: boolean },
) {
  if (uid !== db.uid) throw new Problem("Private student records.", 403);
  const [state, initialCatalog, initialSync, bookmarks, tracking, dismissed] =
    await Promise.all([
      db.load(),
      readNptelCatalog(db),
      readLatestSyncLog(db),
      readStudentBookmarks(db),
      readStudentTracking(db),
      readDismissedReminders(db),
    ]);
  const profile = state.profile;
  if (!profile) throw new Problem("Complete your student profile first.", 403);

  let courses = initialCatalog;
  let sync = initialSync;
  const isStale =
    !sync ||
    !courses.length ||
    (sync.status !== "error" &&
      Date.now() - Date.parse(sync.syncedAt) > DAY_MS);

  if (isStale && !options?.skipAutoSync) {
    const synced = await runNptelSync(db);
    if (synced.courses.length) courses = synced.courses;
    sync = synced.sync;
  }

  // Merge any persisted enriched course details
  const trackedOrBookmarkedIds = Array.from(
    new Set([
      ...bookmarks,
      ...tracking.map((t) => t.courseId),
    ]),
  );
  const detailMap = await readCourseDetailsMap(db, trackedOrBookmarkedIds);
  if (detailMap.size) {
    courses = courses.map((c) => detailMap.get(c.id) || c);
  }

  const ledger = calculateLedger(profile, state.entries);
  const remainingRule317 =
    categoryRemaining(profile, state.entries, "3.17") ?? 40;
  const completedSig = state.entries
    .filter((e) => e.code === "3.17")
    .map((e) => `${e.id}:${e.title}:${e.sfa?.status || ""}`)
    .join("|");
  const signature = recommendationSignature({
    branch: profile.branch,
    semester: profile.semester,
    remainingGroup3: ledger.deficits[2] ?? 0,
    remaining317: remainingRule317,
    completedHash: completedSig,
    syncedAt: sync?.syncedAt || "none",
  });

  let recommendations = options?.forceAi
    ? null
    : await readStudentRecommendations(db, signature);
  if (!recommendations && courses.length) {
    recommendations = await generateNptelRecommendations(
      courses,
      profile,
      state.entries,
      state.events,
      tracking,
      options?.forceAi || hasGroqKey(),
    );
    await writeStudentRecommendations(db, signature, recommendations).catch(
      () => {},
    );
  }
  recommendations = recommendations || [];

  // Lazily enrich the top 3 recommended courses once so dashboard cards show full descriptions/fees
  const topIds = recommendations.slice(0, 3).map((r) => r.courseId);
  const topDetailMap = await readCourseDetailsMap(db, topIds);
  const byId = new Map(courses.map((c) => [c.id, c]));
  const toEnrich = topIds
    .map((id) => topDetailMap.get(id) || byId.get(id))
    .filter((c): c is NptelCourse => !!c && !c.detailsLoaded);
  if (toEnrich.length && !options?.skipAutoSync) {
    const enriched = await Promise.allSettled(
      toEnrich.map(async (c) => {
        const fresh = await enrichNptelCourse(c);
        await writeCourseDetail(db, fresh).catch(() => {});
        return fresh;
      }),
    );
    for (const r of enriched) {
      if (r.status === "fulfilled") {
        byId.set(r.value.id, r.value);
      }
    }
    courses = courses.map((c) => byId.get(c.id) || c);
  }

  const eligibilities: Record<string, NptelEligibility> = {};
  for (const c of courses) {
    eligibilities[c.id] = evaluateNptelEligibility(
      c,
      profile,
      state.entries,
      state.events,
    );
  }

  const reminders = buildStudentNptelReminders(byId, tracking, dismissed);
  const curriculum = getCurriculumContext(profile.branch, profile.semester);

  return {
    courses,
    recommendations,
    topThree: recommendations
      .slice(0, 3)
      .map((r) => ({
        course: byId.get(r.courseId)!,
        recommendation: r,
        eligibility: eligibilities[r.courseId],
      }))
      .filter((x) => !!x.course),
    eligibilities,
    bookmarks,
    tracking,
    reminders,
    sync,
    curriculum,
    aiAvailable: hasGroqKey(),
  };
}

export async function getEnrichedCourseDetail(
  db: PointUpDB,
  uid: string,
  courseId: string,
) {
  if (uid !== db.uid) throw new Problem("Private student records.", 403);
  const [state, catalog, tracking] = await Promise.all([
    db.load(),
    readNptelCatalog(db),
    readStudentTracking(db),
  ]);
  if (!state.profile) throw new Problem("Complete your student profile first.", 403);
  const cachedDetail = await readCourseDetail(db, courseId);
  const baseCourse = cachedDetail || catalog.find((c) => c.id === courseId);
  if (!baseCourse) throw new Problem("Course not found.", 404);

  let course = baseCourse;
  const detailStale =
    !course.detailsLoaded ||
    Date.now() - Date.parse(course.lastVerifiedAt) > DAY_MS;
  if (detailStale) {
    try {
      course = await enrichNptelCourse(course);
      await writeCourseDetail(db, course).catch(() => {});
    } catch {
      // Keep verified catalog fields if live detail fetch fails
    }
  }
  const recs = await generateNptelRecommendations(
    [course],
    state.profile,
    state.entries,
    state.events,
    tracking,
    false,
  );
  return {
    course,
    eligibility: evaluateNptelEligibility(
      course,
      state.profile,
      state.entries,
      state.events,
    ),
    recommendation: recs[0],
    phase: nptelCoursePhase(course),
  };
}
