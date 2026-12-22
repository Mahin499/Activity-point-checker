import { useEffect, useState } from "react";
import { Bookmark, MapPin, Sparkles, ArrowUpRight } from "lucide-react";
import {
  bands,
  byCode,
  groups,
  rules,
  maximum,
  type Rule,
} from "@/lib/catalog";
import { suggestActivities, type Ledger } from "@/lib/engine";
import {
  activeEvent,
  deadlineLabel,
  listingExpiry,
  istTime,
} from "@/lib/event-dates";
import { EventExpiry, Registration, useEventClock } from "./EventTiming";
import { type Opportunity, type State, type Plan } from "@/lib/model";
import type {
  NptelCourse,
  NptelTrackingStatus,
  NptelViewData,
} from "@/lib/nptel";
import { request } from "@/lib/browser";
import { Field, Select, dateText } from "./UI";
import NptelExplorer from "./NptelExplorer";
import type { Save } from "./Tracker";
import type { Go } from "./Home";
function RuleInfo({ r }: { r: Rule }) {
  return (
    <details>
      <summary>Eligibility & scoring</summary>
      <p>{r.evidence}</p>
      <p>
        {r.repeat} ·{" "}
        {r.cap ? "Cap " + r.cap + " across " + r.scope : "Cap unconfirmed"}
      </p>
      {Object.entries(r.options).map(([name, n]) => (
        <p key={name}>
          {name} ·{" "}
          {bands[name]
            ? bands[name]
                .slice(0, 3)
                .map((x, i) => x + "+ earns " + (30 - 5 * i))
                .join(", ")
            : name === "GATE AIR"
              ? "Top 5000 earns 30, top 15000 earns 25, qualified earns 20"
              : n + " pts"}
        </p>
      ))}
      <p>
        Handbook p. {r.page} · PDF p. {r.pdf}
      </p>
      <p>{r.review}</p>
    </details>
  );
}
export default function Explore({
  state,
  go,
  save,
  l,
  filter,
  book,
  ai,
  nptelData = null,
  nptelLoading = false,
  nptelError = "",
  onNptelRefresh,
  onNptelRankAi,
  onNptelBookmark,
  onNptelTrack,
  onNptelDismiss,
  onNptelUpload,
}: {
  state: State;
  go: Go;
  save: Save;
  l: Ledger;
  filter: string;
  book: boolean;
  ai: boolean;
  nptelData?: NptelViewData | null;
  nptelLoading?: boolean;
  nptelError?: string;
  onNptelRefresh?: () => Promise<void>;
  onNptelRankAi?: () => Promise<void>;
  onNptelBookmark?: (courseId: string, saved: boolean) => Promise<void>;
  onNptelTrack?: (
    courseId: string,
    status: NptelTrackingStatus | "",
  ) => Promise<void>;
  onNptelDismiss?: (ids: string[]) => Promise<void>;
  onNptelUpload?: (course: NptelCourse) => void;
}) {
  const isNptelFilter =
    !book && (filter === "nptel" || filter.startsWith("nptel:"));
  const [tab, T] = useState(
      book ? "Rules" : isNptelFilter ? "NPTEL Courses" : "For you",
    ),
    [query, Q] = useState(""),
    [group, G] = useState(""),
    [location, L] = useState(""),
    [date, D] = useState(""),
    [min, N] = useState(""),
    [order, O] = useState<number[]>([]),
    [msg, M] = useState(""),
    [busy, B] = useState(false);
  useEffect(() => {
    if (!book && (filter === "nptel" || filter.startsWith("nptel:"))) {
      T("NPTEL Courses");
    }
  }, [book, filter]);
  const [detail, setDetail] = useState("");
  const clock = useEventClock();
  const p = state.profile!,
    all = suggestActivities(p, l, state.events, location);
  const ranked = Array.from(new Set([...order, ...all.map((_, i) => i)]))
    .map((i) => all[i])
    .filter(Boolean)
    .sort((a, b) => b.gap - a.gap);
  const match = (r: Rule, name: string, n: number) =>
    !(
      !r ||
      (group && +group !== r.group) ||
      n < Number(min) ||
      ![r.code, r.name, name]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase())
    );
  const items = ranked
    .filter((x) => match(x.r, x.title, x.potential))
    .sort(
      (a, b) =>
        Number(b.r.code === filter || b.event?.id === filter) -
        Number(a.r.code === filter || a.event?.id === filter),
    );
  async function rank() {
    if (
      !confirm(
        "Share semester, location entered here, graduation date, remaining points per group and candidate options with PointUp AI for ranking? No certificate files will be sent.",
      )
    )
      return;
    B(true);
    M("");
    try {
      const result = await request<{ order: number[] }>(
        tab === "My plan" ? "plan" : "recommend",
        { place: location, consent: true },
      );
      O(result.order);
      M(
        "PointUp AI ranked the available options. All point values are estimates.",
      );
    } catch (e) {
      M((e as Error).message);
    } finally {
      B(false);
    }
  }
  async function plan(id: string, status: Plan[string] | "") {
    try {
      await save({ action: "plan", id, status });
    } catch (e) {
      M((e as Error).message);
    }
  }
  const live = state.events
    .filter((e) => activeEvent(e, clock))
    .sort((a, b) => a.start.localeCompare(b.start));
  const events = (
    tab === "My plan" ? state.events.filter((e) => state.plan[e.id]) : live
  ).filter(
    (e) =>
      match(byCode[e.code], e.title + " " + e.organizer, e.points) &&
      (!date || e.start >= date) &&
      (!location ||
        [e.place, e.district, e.mode]
          .join(" ")
          .toLowerCase()
          .includes(location.toLowerCase())),
  );
  const remaining = [...l.deficits],
    used = { ...l.used };
  const roadmap = ranked.flatMap((x) => {
    const i = x.r.group - 1,
      s = x.r.scope;
    const pts = Math.min(
      remaining[i],
      x.potential,
      (x.r.cap || 0) - (used[s] || 0),
    );
    if (pts <= 0 || (x.event && state.plan[x.event.id] === "Completed"))
      return [];
    remaining[i] -= pts;
    used[s] = (used[s] || 0) + pts;
    return [{ ...x, pts }];
  });
  function eventCard(e: Opportunity) {
    const cutoff = listingExpiry(e.start, e.deadline);
    const r = byCode[e.code],
      saved = state.plan[e.id];
    return (
      <article key={e.id} className="glass pane stack">
        {(e.poster || e.banner) && (
          <img
            src={e.poster || e.banner}
            alt={`${e.title} banner`}
            className="explore-banner"
            style={
              e.poster
                ? { objectFit: "contain", height: detail ? "auto" : 180 }
                : undefined
            }
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={(ev) => {
              ev.currentTarget.style.display = "none";
            }}
          />
        )}
        <div className="between flex-wrap" style={{ gap: 8 }}>
          <b>
            Group {groups[r.group - 1]} · Rule {e.code} · {e.points} pts
          </b>
          <div className="actions" style={{ gap: 6 }}>
            {e.aiAssessed && (
              <span className="badge open">AI-assessed event</span>
            )}
            {e.categoryTag && <span className="badge">{e.categoryTag}</span>}
            <button
              aria-label={saved ? "Unsave" : "Bookmark"}
              onClick={() => plan(e.id, saved ? "" : "Planned")}
            >
              <Bookmark fill={saved ? "currentColor" : "none"} />
            </button>
          </div>
        </div>
        <h3>{e.title}</h3>
        <p>
          {e.organizer} · {e.mode} · {e.place}
        </p>
        <p>
          {e.level ? e.level + " level · " : ""}
          {e.fee || "Fee not listed"}
        </p>
        <p>
          {dateText(e.start)}
          {e.eventTime && " · " + e.eventTime}
        </p>
        {e.deadline && (
          <p>Registration deadline · {deadlineLabel(e.deadline)}</p>
        )}
        <strong className="accent">
          {e.assessmentStatus === "AMBER"
            ? "Estimated points · Eligibility not confirmed"
            : e.list
              ? "Approval reference " + e.list
              : "Potential points · Certificate required"}
        </strong>
        <EventExpiry cutoff={cutoff} now={clock} />
        {detail === e.id ? (
          <>
            <p>
              {e.conditions} ·{" "}
              {e.code === "3.17"
                ? "Approved hours"
                : "Estimated hours for planning"}{" "}
              {e.hours}
            </p>
            {e.verificationNote && <p className="hint">{e.verificationNote}</p>}
            <RuleInfo r={r} />
            {e.sources?.length ? (
              <details>
                <summary>
                  Source verification details ({e.sources.length})
                </summary>
                <div className="stack" style={{ gap: 4, marginTop: 6 }}>
                  {e.sources.map((src) => (
                    <a
                      key={src.url}
                      href={src.url}
                      rel="noopener noreferrer"
                      referrerPolicy="no-referrer"
                      target="_blank"
                      className="link"
                    >
                      {src.title} ↗
                    </a>
                  ))}
                </div>
              </details>
            ) : e.source ? (
              <a
                href={e.source}
                rel="noopener noreferrer"
                referrerPolicy="no-referrer"
                target="_blank"
                className="link"
              >
                Source checked {dateText(e.checked)}
              </a>
            ) : null}
            {e.mode !== "Online" && e.place !== "Venue not listed" && (
              <a
                className="link"
                href={
                  "https://www.google.com/maps/dir/?api=1&destination=" +
                  encodeURIComponent(e.place)
                }
                target="_blank"
                rel="noreferrer"
              >
                <MapPin size={16} />
                Directions
              </a>
            )}
          </>
        ) : (
          <button className="link" onClick={() => setDetail(e.id)}>
            Event details <ArrowUpRight size={16} />
          </button>
        )}
        <Registration
          link={e.link}
          cutoff={e.expired ? 0 : cutoff}
          now={clock}
        />
        {saved && (
          <Select
            label="Plan status"
            value={saved}
            options={["Planned", "Applied", "Completed"]}
            onChange={(v) => plan(e.id, v as Plan[string])}
          />
        )}
        {saved === "Completed" && (
          <button className="link" onClick={() => go("Scan", e.id)}>
            Add certificate
          </button>
        )}
      </article>
    );
  }
  const selected = state.events.find((e) => e.id === detail);
  if (selected)
    return (
      <div className="stack">
        <button className="link" onClick={() => setDetail("")}>
          ← Back to {tab}
        </button>
        {eventCard(selected)}
      </div>
    );
  return (
    <div className="stack">
      <section className="glass pane stack">
        {!book && (
          <div className="tabs">
            {["For you", "All Events", "NPTEL Courses", "My plan", "Rules"].map(
              (x) => (
                <button
                  key={x}
                  aria-pressed={tab === x}
                  onClick={() => {
                    T(x);
                    M("");
                  }}
                >
                  {x}
                </button>
              ),
            )}
          </div>
        )}
        {tab !== "NPTEL Courses" && (
          <div className="filters">
            <Field
              label="Activity or rule"
              placeholder="Search"
              value={query}
              onChange={Q}
            />
            <Select
              label="Group"
              value={group}
              options={groups.map(
                (g, i) => [String(i + 1), "Group " + g] as [string, string],
              )}
              onChange={G}
              empty="All groups"
            />
            <Field
              label="Minimum points"
              type="number"
              min={0}
              value={min}
              onChange={N}
            />
            {tab !== "Rules" && (
              <Field
                label="City / district"
                value={location}
                onChange={(v) => {
                  L(v);
                  O([]);
                }}
              />
            )}
            {["All Events", "My plan"].includes(tab) && (
              <Field
                label="Event date from"
                type="date"
                value={date}
                onChange={D}
              />
            )}
          </div>
        )}
        {["For you", "My plan"].includes(tab) && (
          <>
            <p className="hint">
              Remaining points ·{" "}
              {l.deficits
                .map((n, i) => "Group " + groups[i] + " " + n)
                .join(" · ")}
              <br />
              Suggestions prioritize the largest group gaps. Activity ideas
              describe handbook categories. All Events also includes listings
              outside your branch, semester and remaining point needs.
            </p>
            {ai ? (
              <button
                className="primary self-start"
                onClick={rank}
                disabled={busy}
              >
                <Sparkles />
                {busy
                  ? "Ranking…"
                  : tab === "My plan"
                    ? "Plan with PointUp AI"
                    : "Personalize with AI"}
              </button>
            ) : (
              <p className="hint">
                Local ranking active. PointUp AI is currently unavailable.
              </p>
            )}
          </>
        )}
        {msg && <p role="status">{msg}</p>}
      </section>
      {tab === "My plan" && (
        <section className="glass pane stack">
          <h2>
            Semester {p.semester} to {dateText(p.graduation)}
          </h2>
          {roadmap.map((x, i) => (
            <div className="between history" key={i}>
              <div>
                <h4>
                  {i + 1}. {x.title}
                </h4>
                <p className="hint">
                  Group {groups[x.r.group - 1]} ·{" "}
                  {x.event
                    ? "Listing closes " +
                      istTime(listingExpiry(x.event.start, x.event.deadline))
                    : "Estimated " + x.hours + " hours"}
                </p>
              </div>
              <b>+{x.pts} pts</b>
            </div>
          ))}
          <p>
            Uncovered points · {remaining.join(" / ")} across Groups I, II and
            III
          </p>
          <h3>Saved opportunities</h3>
        </section>
      )}
      {tab === "NPTEL Courses" ? (
        <NptelExplorer
          profile={p}
          data={nptelData}
          loading={nptelLoading}
          error={nptelError}
          initialCourseId={filter.startsWith("nptel:") ? filter.slice(6) : ""}
          onRefresh={onNptelRefresh || (async () => {})}
          onRankAi={onNptelRankAi || (async () => {})}
          onBookmark={onNptelBookmark || (async () => {})}
          onTrack={onNptelTrack || (async () => {})}
          onDismissReminder={onNptelDismiss || (async () => {})}
          onUploadCertificate={onNptelUpload || (() => go("Scan", "3.17"))}
        />
      ) : tab === "Rules" || tab === "For you" ? (
        <div className="cards">
          {(tab === "Rules"
            ? rules
                .filter((r) => match(r, r.name, maximum(r)))
                .map((r) => ({
                  r,
                  title: r.name,
                  potential: maximum(r),
                  event: undefined,
                }))
            : items
          ).map(({ r, title, potential, event }) =>
            event ? (
              eventCard(event)
            ) : (
              <article key={r.code} className={"glass pane stack g" + r.group}>
                <b className="accent">
                  Group {groups[r.group - 1]} · {r.code}
                </b>
                <h3>{title}</h3>
                <p>
                  {r.cap === null
                    ? "Category limit unspecified"
                    : "Up to " + potential + " pts"}{" "}
                  ·{" "}
                  {r.kind === "hours"
                    ? "1 pt per approved hour"
                    : "Handbook category"}
                </p>
                <RuleInfo r={r} />
                <button className="link" onClick={() => go("Scan", r.code)}>
                  Record activity
                  <ArrowUpRight size={16} />
                </button>
              </article>
            ),
          )}
          {tab === "For you" && !items.length && (
            <p>No recommendations match your remaining gaps and filters.</p>
          )}
        </div>
      ) : (
        <div className="cards">
          {events.map(eventCard)}
          {!events.length && (
            <p className="glass pane">
              {tab === "My plan"
                ? "No matching bookmarks."
                : "No upcoming events match. Check the official KTU notices or use the handbook ideas to plan."}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
