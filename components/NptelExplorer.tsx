"use client";
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Bookmark,
  CheckCircle2,
  Clock3,
  ExternalLink,
  RefreshCw,
  Sparkles,
  Upload,
} from "lucide-react";
import { getCurriculumContext, ktuBranches } from "@/lib/ktu-curriculum";
import type { Profile } from "@/lib/model";
import {
  nptelCoursePhase,
  nptelStatuses,
  nptelTrackingStatuses,
  type NptelCourse,
  type NptelDetailResponse,
  type NptelTrackingStatus,
  type NptelViewData,
} from "@/lib/nptel";
import { request } from "@/lib/browser";
import { Field, Modal, Select, dateText } from "./UI";

const VIEWS = [
  "Recommended for You",
  "Upcoming NPTEL Courses",
  "Enrollment Open",
  "Branch-Specific Courses",
  "Closing Soon",
  "Bookmarked Courses",
  "My Learning",
] as const;
type NptelView = (typeof VIEWS)[number];

function NptelSkeleton() {
  return (
    <div className="cards" aria-label="Loading NPTEL courses">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <article key={i} className="glass pane stack nptel-card">
          <div className="skeleton skeleton-chip" />
          <div className="skeleton skeleton-title" />
          <div className="skeleton skeleton-line" />
          <div className="skeleton skeleton-line short" />
          <div className="skeleton skeleton-btn" />
        </article>
      ))}
    </div>
  );
}

export default function NptelExplorer({
  profile,
  data,
  loading,
  error,
  initialCourseId = "",
  onRefresh,
  onRankAi,
  onBookmark,
  onTrack,
  onDismissReminder,
  onUploadCertificate,
}: {
  profile: Profile;
  data: NptelViewData | null;
  loading: boolean;
  error: string;
  initialCourseId?: string;
  onRefresh: () => Promise<void>;
  onRankAi: () => Promise<void>;
  onBookmark: (courseId: string, saved: boolean) => Promise<void>;
  onTrack: (
    courseId: string,
    status: NptelTrackingStatus | "",
  ) => Promise<void>;
  onDismissReminder: (ids: string[]) => Promise<void>;
  onUploadCertificate: (course: NptelCourse) => void;
}) {
  const [view, setView] = useState<NptelView>("Recommended for You");
  const [query, setQuery] = useState("");
  const [branchFilter, setBranchFilter] = useState<string>(
    () => getCurriculumContext(profile.branch, profile.semester).branchCode,
  );
  const [semesterFilter, setSemesterFilter] = useState<string>(() =>
    String(profile.semester),
  );
  const [durationFilter, setDurationFilter] = useState("");
  const [difficultyFilter, setDifficultyFilter] = useState("");
  const [instituteFilter, setInstituteFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [pointsFilter, setPointsFilter] = useState("");
  const [busyAction, setBusyAction] = useState("");
  const [actionMsg, setActionMsg] = useState("");
  const [detailId, setDetailId] = useState(initialCourseId);
  const [detailData, setDetailData] = useState<NptelDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => {
    setBranchFilter(
      getCurriculumContext(profile.branch, profile.semester).branchCode,
    );
    setSemesterFilter(String(profile.semester));
  }, [profile.branch, profile.semester]);

  useEffect(() => {
    if (initialCourseId) {
      void openDetails(initialCourseId);
    }
  }, [initialCourseId]);

  async function openDetails(id: string) {
    setDetailId(id);
    setDetailData(null);
    setDetailLoading(true);
    try {
      const res = await request<NptelDetailResponse>(
        `nptel/course?id=${encodeURIComponent(id)}`,
      );
      setDetailData(res);
    } catch (err) {
      setActionMsg((err as Error).message);
    } finally {
      setDetailLoading(false);
    }
  }

  const recById = useMemo(
    () => new Map((data?.recommendations || []).map((r) => [r.courseId, r])),
    [data],
  );
  const bookmarkSet = useMemo(
    () => new Set(data?.bookmarks || []),
    [data],
  );
  const trackingMap = useMemo(
    () => new Map((data?.tracking || []).map((t) => [t.courseId, t])),
    [data],
  );
  const institutes = useMemo(() => {
    const set = new Set<string>();
    for (const c of data?.courses || []) {
      if (c.institute) set.add(c.institute);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [data]);

  const filterCurriculum = useMemo(() => {
    const branchLabel = branchFilter === "ALL" ? "" : branchFilter;
    const sem = semesterFilter ? Number(semesterFilter) : profile.semester;
    return getCurriculumContext(branchLabel || profile.branch, sem);
  }, [branchFilter, semesterFilter, profile.branch, profile.semester]);

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    return data.courses
      .map((course) => {
        const phase = nptelCoursePhase(course);
        const rec = recById.get(course.id);
        const el = data.eligibilities[course.id];
        const track = trackingMap.get(course.id);
        return { course, phase, rec, el, track };
      })
      .filter(({ course, phase, rec, el, track }) => {
        if (view === "Recommended for You") {
          if (phase.status === "Closed") return false;
        } else if (view === "Upcoming NPTEL Courses") {
          if (!phase.isUpcoming) return false;
        } else if (view === "Enrollment Open") {
          if (!phase.isEnrollmentOpen) return false;
        } else if (view === "Branch-Specific Courses") {
          if (phase.status === "Closed") return false;
          const haystack = `${course.discipline} ${course.title} ${course.domain}`.toLowerCase();
          const discHit = filterCurriculum.disciplines.some((d) =>
            haystack.includes(d.toLowerCase().split(" ")[0]),
          );
          const kwHit = filterCurriculum.coreKeywords.some((k) =>
            haystack.includes(k.toLowerCase()),
          );
          if (!discHit && !kwHit) return false;
        } else if (view === "Closing Soon") {
          if (!phase.isClosingSoon) return false;
        } else if (view === "Bookmarked Courses") {
          if (!bookmarkSet.has(course.id)) return false;
        } else if (view === "My Learning") {
          if (!track) return false;
        }

        if (q) {
          const blob = [
            course.title,
            course.code,
            course.discipline,
            course.institute,
            course.instructor,
            course.domain,
          ]
            .join(" ")
            .toLowerCase();
          if (!blob.includes(q)) return false;
        }
        if (
          branchFilter &&
          branchFilter !== "ALL" &&
          view !== "Bookmarked Courses" &&
          view !== "My Learning"
        ) {
          const hay = `${course.discipline} ${course.title} ${course.domain}`.toLowerCase();
          const matchesFilterBranch =
            filterCurriculum.disciplines.some((d) =>
              hay.includes(d.toLowerCase().split(" ")[0]),
            ) ||
            filterCurriculum.coreKeywords.some((k) =>
              hay.includes(k.toLowerCase()),
            ) ||
            (rec?.branchScore ?? 0) >= 45;
          if (!matchesFilterBranch) return false;
        }
        if (durationFilter && String(course.durationWeeks) !== durationFilter) {
          return false;
        }
        if (difficultyFilter) {
          const target = difficultyFilter.toUpperCase();
          const matchLevel = course.level.toUpperCase().includes(target);
          const matchBand =
            rec?.difficultyBand.toUpperCase() === target ||
            (target === "FOUNDATIONAL" && course.durationWeeks <= 8 && !course.level.startsWith("PG")) ||
            (target === "ADVANCED" && (course.level.includes("PG") || course.durationWeeks === 12));
          if (!matchLevel && !matchBand) return false;
        }
        if (instituteFilter && course.institute !== instituteFilter) {
          return false;
        }
        if (statusFilter && phase.status !== statusFilter) {
          return false;
        }
        if (pointsFilter === "approved" && !el?.approvedListMatched) {
          return false;
        }
        if (pointsFilter === "unconfirmed" && el?.approvedListMatched) {
          return false;
        }
        if (
          pointsFilter === "earned" &&
          !(el?.earnedPoints || el?.pendingSfaPoints)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (view === "Closing Soon") {
          return a.phase.daysToEnrollDeadline - b.phase.daysToEnrollDeadline;
        }
        return (b.rec?.score ?? 0) - (a.rec?.score ?? 0);
      });
  }, [
    data,
    view,
    query,
    branchFilter,
    durationFilter,
    difficultyFilter,
    instituteFilter,
    statusFilter,
    pointsFilter,
    recById,
    trackingMap,
    bookmarkSet,
    filterCurriculum,
  ]);

  const activeReminders = (data?.reminders || []).filter((r) => !r.dismissed);

  async function runSync() {
    setBusyAction("sync");
    setActionMsg("");
    try {
      await onRefresh();
      setActionMsg("Synchronized official NPTEL course listings.");
    } catch (err) {
      setActionMsg((err as Error).message);
    } finally {
      setBusyAction("");
    }
  }

  async function runAiRank() {
    setBusyAction("ai");
    setActionMsg("");
    try {
      await onRankAi();
      setActionMsg(
        "Updated semester-aware course ranking from official NPTEL data.",
      );
    } catch (err) {
      setActionMsg((err as Error).message);
    } finally {
      setBusyAction("");
    }
  }

  const modalCourse =
    detailData?.course ||
    data?.courses.find((c) => c.id === detailId) ||
    null;
  const modalEligibility =
    detailData?.eligibility || (modalCourse ? data?.eligibilities[modalCourse.id] : undefined);
  const modalPhase = modalCourse ? nptelCoursePhase(modalCourse) : null;
  const modalTracking = modalCourse ? trackingMap.get(modalCourse.id) : undefined;

  return (
    <div className="stack">
      <section className="glass pane stack">
        <div className="between flex-wrap">
          <div className="stack" style={{ gap: 4 }}>
            <h2>
              <Sparkles size={20} className="blue" /> NPTEL Upcoming Courses
            </h2>
            <p className="hint">
              Profile: <b>S{profile.semester} {profile.branch}</b> · KTU 2024
              Scheme ({data?.curriculum.difficultyTarget || filterCurriculum.difficultyTarget}) ·{" "}
              {data?.sync ? (
                <>
                  {data.sync.semester || "Active"} · {data.courses.length}{" "}
                  verified courses · Last verified{" "}
                  {new Date(data.sync.syncedAt).toLocaleString("en-IN", {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </>
              ) : (
                "Official listings from nptel.ac.in & onlinecourses.nptel.ac.in"
              )}
            </p>
          </div>
          <div className="actions flex-wrap">
            {data?.aiAvailable && (
              <button
                type="button"
                className="secondary"
                disabled={!!busyAction || loading}
                onClick={runAiRank}
              >
                <Sparkles />
                {busyAction === "ai" ? "Ranking…" : "AI Rank"}
              </button>
            )}
            <button
              type="button"
              className="primary"
              disabled={!!busyAction || loading}
              onClick={runSync}
            >
              <RefreshCw className={busyAction === "sync" ? "spin" : ""} />
              {busyAction === "sync" ? "Syncing…" : "Refresh courses"}
            </button>
          </div>
        </div>

        {data?.sync?.status === "error" && (
          <div className="notice between flex-wrap" role="status">
            <span>
              Live sync issue ({data.sync.error || "network restriction"}).
              Showing previously verified listings from{" "}
              {dateText(data.sync.syncedAt.slice(0, 10))}.
            </span>
          </div>
        )}

        {(error || actionMsg) && (
          <p role="status" className={error ? "error" : "notice"}>
            {error || actionMsg}
          </p>
        )}

        {!!activeReminders.length && (
          <div className="notice stack">
            <div className="between flex-wrap">
              <strong>NPTEL milestones &amp; reminders ({activeReminders.length})</strong>
              <button
                type="button"
                className="link"
                onClick={() =>
                  onDismissReminder(activeReminders.map((r) => r.id))
                }
              >
                Dismiss all
              </button>
            </div>
            {activeReminders.slice(0, 3).map((r) => (
              <div key={r.id} className="between flex-wrap">
                <span className="hint">{r.message}</span>
                {r.kind === "certificate_submission" &&
                  data?.courses.find((c) => c.id === r.courseId) && (
                    <button
                      type="button"
                      className="link"
                      onClick={() =>
                        onUploadCertificate(
                          data.courses.find((c) => c.id === r.courseId)!,
                        )
                      }
                    >
                      <Upload size={14} /> Upload Certificate
                    </button>
                  )}
              </div>
            ))}
          </div>
        )}

        <div className="tabs nptel-tabs">
          {VIEWS.map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => setView(v)}
            >
              {v}
              {v === "Bookmarked Courses" && bookmarkSet.size > 0
                ? ` (${bookmarkSet.size})`
                : v === "My Learning" && trackingMap.size > 0
                  ? ` (${trackingMap.size})`
                  : ""}
            </button>
          ))}
        </div>

        <div className="filters">
          <Field
            label="Course, ID, or instructor"
            placeholder="Search NPTEL courses"
            value={query}
            onChange={setQuery}
          />
          <Select
            label="Branch"
            value={branchFilter}
            options={[
              ["ALL", "All branches"],
              ...ktuBranches.map((b) => [b.code, b.label] as [string, string]),
            ]}
            onChange={setBranchFilter}
          />
          <Select
            label="Semester"
            value={semesterFilter}
            options={[1, 2, 3, 4, 5, 6, 7, 8].map(
              (s) => [String(s), `S${s}`] as [string, string],
            )}
            empty="All semesters"
            onChange={setSemesterFilter}
          />
          <Select
            label="Duration"
            value={durationFilter}
            options={[
              ["4", "4 Weeks"],
              ["8", "8 Weeks"],
              ["12", "12 Weeks"],
            ]}
            empty="All durations"
            onChange={setDurationFilter}
          />
          <Select
            label="Difficulty"
            value={difficultyFilter}
            options={[
              ["Foundational", "Foundational (S1–S2)"],
              ["Core", "Core (S3–S4)"],
              ["Intermediate", "Intermediate (S5–S6)"],
              ["Advanced", "Advanced (S7–S8)"],
              ["UG", "UG"],
              ["PG", "PG"],
              ["UG/PG", "UG/PG"],
            ]}
            empty="All levels"
            onChange={setDifficultyFilter}
          />
          <Select
            label="Institute"
            value={instituteFilter}
            options={institutes}
            empty="All institutes"
            onChange={setInstituteFilter}
          />
          <Select
            label="Enrollment status"
            value={statusFilter}
            options={[...nptelStatuses]}
            empty="All statuses"
            onChange={setStatusFilter}
          />
          <Select
            label="Potential activity points"
            value={pointsFilter}
            options={[
              ["approved", "KTU approved list match"],
              ["unconfirmed", "Eligibility not confirmed"],
              ["earned", "Earned / Pending SFA"],
            ]}
            empty="Rule 3.17 (All)"
            onChange={setPointsFilter}
          />
        </div>
      </section>

      {loading && !data ? (
        <NptelSkeleton />
      ) : (
        <>
          <p className="hint">
            Showing {Math.min(filtered.length, 48)} of {filtered.length} matching
            NPTEL courses · Rule 3.17 requires KTU-published approval and SFA
            verification before points count.
          </p>
          <div className="cards">
            {filtered.slice(0, 48).map(({ course, phase, rec, el, track }) => {
              const saved = bookmarkSet.has(course.id);
              return (
                <article
                  key={course.id}
                  className="glass pane stack g3 nptel-card"
                >
                  <div className="between flex-wrap">
                    <div className="nptel-chip-row">
                      <span
                        className={
                          "badge " +
                          (phase.isEnrollmentOpen
                            ? "open"
                            : phase.status === "Closed"
                              ? "other"
                              : "verified")
                        }
                      >
                        {phase.status}
                      </span>
                      {phase.isClosingSoon && (
                        <span className="badge warning">
                          <AlertTriangle size={12} /> Closing{" "}
                          {phase.daysToEnrollDeadline === 0
                            ? "today"
                            : `in ${phase.daysToEnrollDeadline}d`}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      aria-label={
                        saved ? "Remove bookmark" : "Bookmark course"
                      }
                      onClick={() => onBookmark(course.id, !saved)}
                    >
                      <Bookmark fill={saved ? "currentColor" : "none"} />
                    </button>
                  </div>

                  <div>
                    <h3>{course.title}</h3>
                    <p className="hint">
                      {course.institute || "NPTEL / IIT"} ·{" "}
                      {course.durationLabel || "Self-paced"}
                      {course.level ? ` · ${course.level}` : ""}
                    </p>
                  </div>

                  <p className="hint">
                    Enrollment deadline:{" "}
                    <b>
                      {course.enrollmentEndDate
                        ? dateText(course.enrollmentEndDate)
                        : "Check NPTEL portal"}
                    </b>
                  </p>

                  <div className="notice stack" style={{ gap: 6, padding: 12 }}>
                    <b className="accent">
                      Group III · Rule 3.17 ·{" "}
                      {el?.approvedListMatched
                        ? `${el.potentialPoints} potential pts`
                        : "Eligibility not confirmed"}
                    </b>
                    <span className="hint">
                      {el?.confirmedSfaPoints
                        ? `Confirmed: ${el.confirmedSfaPoints} pts`
                        : el?.pendingSfaPoints
                          ? `Pending SFA Verification: ${el.pendingSfaPoints} pts`
                          : el?.earnedPoints
                            ? `Earned (AI): ${el.earnedPoints} pts`
                            : `Remaining Rule 3.17 cap: ${el?.remainingRuleCap ?? 40} pts · SFA required`}
                    </span>
                  </div>

                  {rec && (
                    <p className="hint">
                      <b>{rec.branchRelevanceLabel}</b> — {rec.reason}
                    </p>
                  )}

                  <div className="stack" style={{ gap: 6 }}>
                    <Select
                      label="Tracking (student-reported)"
                      value={track?.status || ""}
                      options={[...nptelTrackingStatuses]}
                      empty="Track course…"
                      onChange={(s) =>
                        onTrack(course.id, s as NptelTrackingStatus | "")
                      }
                    />
                    {track &&
                      (track.status === "Completed" ||
                        track.status === "In Progress") && (
                        <button
                          type="button"
                          className="secondary"
                          onClick={() => onUploadCertificate(course)}
                        >
                          <Upload size={16} /> Upload Certificate
                        </button>
                      )}
                    {track?.status === "Certificate Uploaded" && (
                      <span className="badge verified">
                        <CheckCircle2 size={13} /> Certificate uploaded ·
                        Subject to SFA
                      </span>
                    )}
                  </div>

                  <div className="actions flex-wrap">
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => openDetails(course.id)}
                    >
                      View Details
                    </button>
                    <a
                      className="primary"
                      href={course.registrationUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Enroll Now <ExternalLink size={15} />
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
          {!filtered.length && (
            <p className="glass pane">
              No NPTEL courses match your current view and filters. Try
              broadening the branch, status, or search filter.
            </p>
          )}
        </>
      )}

      {detailId && (
        <Modal
          title={modalCourse?.title || "NPTEL Course Details"}
          close={() => {
            setDetailId("");
            setDetailData(null);
          }}
        >
          {detailLoading && !detailData ? (
            <div className="stack">
              <div className="skeleton skeleton-title" />
              <div className="skeleton skeleton-line" />
              <div className="skeleton skeleton-line short" />
            </div>
          ) : modalCourse ? (
            <div className="stack">
              <div className="nptel-chip-row">
                {modalPhase && (
                  <span
                    className={
                      "badge " +
                      (modalPhase.isEnrollmentOpen ? "open" : "verified")
                    }
                  >
                    {modalPhase.status}
                  </span>
                )}
                {modalCourse.semester && (
                  <span className="badge">{modalCourse.semester}</span>
                )}
                {modalCourse.durationLabel && (
                  <span className="badge">
                    <Clock3 size={12} /> {modalCourse.durationLabel}
                  </span>
                )}
              </div>

              <p>{modalCourse.description}</p>

              <div className="notice stack" style={{ gap: 6 }}>
                <p>
                  <b>Institute:</b> {modalCourse.institute || "NPTEL"}{" "}
                  {modalCourse.coordinatingInstitute &&
                  modalCourse.coordinatingInstitute !== modalCourse.institute
                    ? `(Coordinating: ${modalCourse.coordinatingInstitute})`
                    : ""}
                </p>
                <p>
                  <b>Instructor:</b> {modalCourse.instructor || "NPTEL Faculty"}
                </p>
                <p>
                  <b>Discipline &amp; Level:</b> {modalCourse.discipline || "Engineering"}{" "}
                  {modalCourse.level ? `· ${modalCourse.level}` : ""}
                </p>
                <p>
                  <b>Dates:</b> Starts{" "}
                  {modalCourse.startDate
                    ? dateText(modalCourse.startDate)
                    : "TBA"}{" "}
                  · Ends{" "}
                  {modalCourse.endDate ? dateText(modalCourse.endDate) : "TBA"}
                </p>
                <p>
                  <b>Enrollment deadline:</b>{" "}
                  {modalCourse.enrollmentEndDate
                    ? dateText(modalCourse.enrollmentEndDate)
                    : "See official page"}
                </p>
                <p>
                  <b>Exam registration / Exam date:</b>{" "}
                  {modalCourse.examRegistrationEndDate
                    ? dateText(modalCourse.examRegistrationEndDate)
                    : "TBA"}{" "}
                  /{" "}
                  {modalCourse.examDate
                    ? dateText(modalCourse.examDate)
                    : "TBA"}
                </p>
                <p>
                  <b>Exam fee:</b>{" "}
                  {modalCourse.examFee ||
                    "Free to learn; optional exam fee published on registration form"}
                </p>
                {modalCourse.prerequisites && (
                  <p>
                    <b>Prerequisites:</b> {modalCourse.prerequisites}
                  </p>
                )}
              </div>

              {modalEligibility && (
                <div className="notice stack" style={{ gap: 6 }}>
                  <h4>
                    KTU 2024 Activity Point Analysis · Group{" "}
                    {modalEligibility.groupRoman} · Rule{" "}
                    {modalEligibility.ruleCode}
                  </h4>
                  <p>
                    <b>Status:</b> {modalEligibility.eligibilityLabel} ·{" "}
                    {modalEligibility.sfaRequired
                      ? "SFA Verification Required"
                      : ""}
                  </p>
                  <p>
                    <b>Duration &amp; Credit rule:</b>{" "}
                    {modalEligibility.minimumDurationNote}
                  </p>
                  <p>
                    <b>Certification criteria:</b>{" "}
                    {modalEligibility.certificationRequirements}
                  </p>
                  <p>
                    <b>Remaining limits:</b> Rule 3.17 remaining cap{" "}
                    {modalEligibility.remainingRuleCap} pts · Group III deficit{" "}
                    {modalEligibility.remainingGroupCap} pts
                  </p>
                  <p className="hint">
                    Enrolling does not award points. Points require submitting
                    the completed certificate and passing SFA verification.
                  </p>
                </div>
              )}

              <Select
                label="Track progress (student-reported)"
                value={modalTracking?.status || ""}
                options={[...nptelTrackingStatuses]}
                empty="Not tracked"
                onChange={(s) =>
                  onTrack(modalCourse.id, s as NptelTrackingStatus | "")
                }
              />

              <div className="actions flex-wrap">
                <a
                  className="primary"
                  href={modalCourse.registrationUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Enroll on NPTEL <ArrowUpRight size={16} />
                </a>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => onUploadCertificate(modalCourse)}
                >
                  <Upload size={16} /> Upload Certificate
                </button>
              </div>
              <p className="hint">
                Verified from official NPTEL portal ·{" "}
                {dateText(modalCourse.lastVerifiedAt.slice(0, 10))}
              </p>
            </div>
          ) : (
            <p>Course details could not be loaded.</p>
          )}
        </Modal>
      )}
    </div>
  );
}
