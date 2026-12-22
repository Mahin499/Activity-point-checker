import {useEventClock} from "./EventTiming";
import { motion } from "framer-motion";
import {
  ArrowUpRight,
  BadgeCheck,
  ShieldCheck,
  FileBadge,
  Info,
  Lightbulb,
  Trophy,
  CodeXml,
  Users,
  GraduationCap,
  ChevronRight,
  Sparkles,
  BookOpen,
  Medal,
  HeartHandshake,
  Clock3,
} from "lucide-react";
import { groups, byCode } from "@/lib/catalog";
import type { Entry, State } from "@/lib/model";
import { nptelCoursePhase, type NptelViewData } from "@/lib/nptel";
import {
  counts,
  provisional,
  assessmentLabel,
  additional,
  issuerVerified,
  suggestActivities,
  type Ledger,
} from "@/lib/engine";
import { dateText, LinkButton } from "./UI";
export type Page =
  | "Home"
  | "Scan"
  | "Certificates"
  | "Explore"
  | "Profile"
  | "Rule book"
  | "Reports"
  | "Publish";
export type Go = (p: Page, filter?: string) => void;
const descriptions = [
  "Sports, arts & community",
  "Technical & professional",
  "Innovation & skilling",
];
const icons = [Trophy, CodeXml, Lightbulb];
export function GroupCards({ l, go }: { l: Ledger; go: Go }) {
  return (
    <div className="group-grid">
      {groups.map((roman, i) => {
        const Icon = icons[i],
          n = Math.min(l.groups[i], l.target),
          prov = l.provisionalGroups[i],
          est = Math.min(l.target, l.groups[i] + prov);
        return (
          <button
            key={roman}
            className={"glass group g" + (i + 1)}
            onClick={() => go("Certificates", String(i + 1))}
          >
            <div className="flex items-center gap-3">
              <span className="tile">
                <Icon />
              </span>
              <div className="min-w-0">
                <h3>Group {roman}</h3>
                <p>{descriptions[i]}</p>
              </div>
              <ChevronRight size={17} className="ml-auto muted shrink-0" />
            </div>
            <div className="between count">
              <div>
                <b>{n}</b> / {l.target} pts
              </div>
              <strong>
                {l.deficits[i] ? l.deficits[i] + " left" : "Complete"}
              </strong>
            </div>
            <div className="bar">
              {est > n && (
                <div
                  className="bar-provisional"
                  style={{ width: (est / l.target) * 100 + "%" }}
                />
              )}
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: (n / l.target) * 100 + "%" }}
                transition={{ duration: 0.75 }}
              />
            </div>
            {prov > 0 && (
              <p className="hint group-est">
                +{prov} provisional · est. {est} / {l.target}
              </p>
            )}
          </button>
        );
      })}
    </div>
  );
}
export function RecordIcon({ e }: { e: Entry }) {
  const g = byCode[e.code]?.group || 2,
    Icon =
      e.code === "2.5"
        ? CodeXml
        : e.code === "1.3"
          ? Medal
          : e.code === "3.17"
            ? BookOpen
            : e.code === "1.10"
              ? HeartHandshake
              : FileBadge;
  return (
    <span className={"tile g" + g}>
      <Icon />
    </span>
  );
}
export function Badge({ status }: { status: string }) {
  return (
    <span
      className={
        "badge " +
        (counts(status)
          ? "verified"
          : status === additional || status === provisional || status==="Evidence requested"
            ? "pending"
            : status==="SFA Rejected"?"rejected":"other")
      }
    >
      {assessmentLabel(status)}
    </span>
  );
}
export default function Home({
  state,
  l,
  go,
  view,
  info,
  nptelData = null,
  nptelLoading = false,
}: {
  state: State;
  l: Ledger;
  go: Go;
  view: (e: Entry) => void;
  info: () => void;
  nptelData?: NptelViewData | null;
  nptelLoading?: boolean;
}) {
  useEventClock();
  const ideas = suggestActivities(state.profile!, l, state.events);
  const featured = ideas
    .filter((x, i) => ideas.findIndex((y) => x.r.group === y.r.group) === i)
    .slice(0, 3);
  return (
    <div className="stack sections">
      <section className="glass hero">
        <svg
          className="waves"
          viewBox="0 0 820 260"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="wave" x2=".9" y2="1">
              <stop stopColor="#ffffff" stopOpacity=".05" />
              <stop offset="1" stopColor="#79adff" stopOpacity=".42" />
            </linearGradient>
          </defs>
          {[0, 1, 2].map((i) => (
            <path
              key={i}
              d={`M0 270 Q 200 ${315 - i * 44} 415 ${180 + i * 30} T 850 ${i * 74 - 30} V300H0Z`}
              fill="url(#wave)"
              stroke="#ffffff78"
              strokeWidth="1.5"
            />
          ))}
          <path
            d="M225 259 C510 235 505 18 864 24"
            stroke="white"
            strokeWidth="2"
            opacity=".65"
            fill="none"
          />
        </svg>
        <img
          className="hero-art"
          src="/hero.webp"
          alt=""
          fetchPriority="high"
        />
        <div className="meter">
          <svg viewBox="0 0 200 200" aria-hidden="true">
            <defs>
              <linearGradient id="ring" x1="0" y1="1" x2="0.7" y2="0">
                <stop stopColor="#41c6ff" />
                <stop offset=".55" stopColor="#008cff" />
                <stop offset="1" stopColor="#255bff" />
              </linearGradient>
            </defs>
            <circle
              cx="100"
              cy="100"
              r="87"
              stroke="var(--track)"
              strokeWidth="16"
              fill="none"
            />
            {l.estimatedProgress > l.progress && (
              <motion.circle
                cx="100"
                cy="100"
                r="87"
                stroke="var(--amber)"
                strokeOpacity={0.45}
                strokeWidth="16"
                strokeLinecap="round"
                fill="none"
                transform="rotate(-90 100 100)"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: l.estimatedProgress / l.total }}
                transition={{ duration: 1, ease: "easeOut" }}
              />
            )}
            {!!l.progress && (
              <motion.circle
                cx="100"
                cy="100"
                r="87"
                stroke="url(#ring)"
                strokeWidth="16"
                strokeLinecap="round"
                fill="none"
                transform="rotate(-90 100 100)"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: l.progress / l.total }}
                transition={{ duration: 1, ease: "easeOut" }}
              />
            )}
          </svg>
          <div>
            <b>
              {l.percent}
              <span>%</span>
            </b>
            <small>
              {l.provisional > 0
                ? `Est. ${l.estimatedPercent}%`
                : l.percent === 100
                  ? "Complete"
                  : "Eligible"}
            </small>
          </div>
        </div>
        <div className="hero-copy">
          <button className="hero-label" onClick={info}>
            Activity points <Info size={16} />
          </button>
          <div className="score">
            {l.progress} <span>/ {l.total}</span>
          </div>
          <p>
            <b>{l.remaining} points</b> remaining
          </p>
          {l.provisional > 0 && (
            <p className="hint">
              Estimated with provisional ·{" "}
              <b>
                {l.estimatedProgress} / {l.total}
              </b>{" "}
              ({l.estimatedPercent}%) · {l.estimatedRemaining} left
            </p>
          )}
          <div className="metrics">
            <button onClick={() => go("Certificates", "Confirmed")}>
              <BadgeCheck />
              <b className="confirmed-ink">{l.progress}</b> Confirmed
            </button>
            <button onClick={() => go("Certificates", issuerVerified)}>
              <ShieldCheck />
              <b>{l.verified}</b> Issuer verified
            </button>
            <button onClick={() => go("Certificates", provisional)}>
              <Clock3 />
              <b className="pending-ink">{l.provisional}</b> Provisional
            </button>
          </div>
        </div>
      </section>
      {state.entries.some(e=>e.sfa?.status==="Rejected")&&<button className="badge rejected" onClick={()=>go("Certificates","SFA Rejected")}>{state.entries.filter(e=>e.sfa?.status==="Rejected").length} rejected · View reasons</button>}
      <GroupCards l={l} go={go} />
      <div className="lower">
        <section className="glass pane">
          <div className="between">
            <h2>Recent activity</h2>
            <LinkButton onClick={() => go("Certificates")}>View all</LinkButton>
          </div>
          {!state.entries.length && (
            <div className="empty">
              <FileBadge />
              <h3>No activities yet</h3>
              <button className="link" onClick={() => go("Scan")}>
                Add your first certificate
              </button>
            </div>
          )}
          {state.entries.slice(0, 4).map((e, i) => {
            const row = l.rows[i];
            return (
              <button className="activity" key={e.id} onClick={() => view(e)}>
                <RecordIcon e={e} />
                <div className="grow min-w-0">
                  <h4>{e.title}</h4>
                  <p>
                    {row.group
                      ? "Group " + groups[row.group - 1]
                      : "Unassigned"}{" "}
                    <span>·</span> {dateText(e.date)}
                  </p>
                </div>
                <Badge status={row.status} />
                <strong>
                  {row.points
                    ? "+" + row.points
                    : row.provisional
                      ? "~" + row.provisional + " prov."
                      : "—"}{" "}
                  <small>pts</small>
                </strong>
              </button>
            );
          })}
        </section>
        <section className="glass pane suggestions">
          <div className="between">
            <h2>
              <Sparkles size={21} className="blue" /> For you
            </h2>
            <LinkButton onClick={() => go("Explore")}>Explore</LinkButton>
          </div>
          {featured.map(({ r, title, potential, event }) => {
            const Icon =
              r.group === 3 ? GraduationCap : r.group === 1 ? Users : CodeXml;
            return (
              <button
                key={r.code}
                className={"idea g" + r.group}
                onClick={() => go("Explore", event?.id || r.code)}
              >
                <span className="tile">
                  <Icon />
                </span>
                <div className="grow min-w-0">
                  <h4>{title}</h4>
                  <p>
                    Group {groups[r.group - 1]} <span>·</span>{" "}
                    <b>Up to {potential} pts</b>
                  </p>
                </div>
                <ArrowUpRight size={17} className="muted shrink-0" />
              </button>
            );
          })}
          {!featured.length && (
            <p className="mt-5">
              No further suggestions for your current gaps.
            </p>
          )}
        </section>
      </div>
      <section className="glass pane stack">
        <div className="between flex-wrap">
          <div className="between">
            <h2>
              <GraduationCap size={21} className="blue" /> Recommended NPTEL Courses
            </h2>
            <span className="badge verified">
              S{state.profile!.semester} · {state.profile!.branch}
            </span>
          </div>
          <LinkButton onClick={() => go("Explore", "nptel")}>
            View all
          </LinkButton>
        </div>
        {nptelLoading && !nptelData ? (
          <div className="cards">
            {[0, 1, 2].map((i) => (
              <article key={i} className="glass pane stack">
                <div className="skeleton skeleton-chip" />
                <div className="skeleton skeleton-title" />
                <div className="skeleton skeleton-line short" />
              </article>
            ))}
          </div>
        ) : nptelData?.topThree.length ? (
          <div className="cards">
            {nptelData.topThree.map(({ course, recommendation, eligibility }) => {
              const phase = nptelCoursePhase(course);
              return (
                <article
                  key={course.id}
                  className="glass pane stack g3 nptel-card"
                >
                  <div className="between flex-wrap">
                    <span
                      className={
                        "badge " +
                        (phase.isEnrollmentOpen
                          ? "open"
                          : phase.isClosingSoon
                            ? "warning"
                            : "verified")
                      }
                    >
                      {phase.status}
                    </span>
                    <span className="hint">
                      {course.durationLabel || "NPTEL"}
                    </span>
                  </div>
                  <div>
                    <h4>{course.title}</h4>
                    <p className="hint">{course.institute || "NPTEL"}</p>
                  </div>
                  <p className="hint">{recommendation.reason}</p>
                  <p className="hint">
                    <b>Rule 3.17</b> ·{" "}
                    {eligibility.approvedListMatched
                      ? `Up to ${eligibility.potentialPoints} pts`
                      : "Eligibility not confirmed"}
                  </p>
                  <div className="between">
                    <button
                      type="button"
                      className="link"
                      onClick={() => go("Explore", "nptel:" + course.id)}
                    >
                      View Details
                    </button>
                    <a
                      className="link"
                      href={course.registrationUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Enroll Now <ArrowUpRight size={15} />
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <p className="hint">
            Open Explore to sync upcoming NPTEL courses tailored to your branch
            and semester.
          </p>
        )}
      </section>
    </div>
  );
}
