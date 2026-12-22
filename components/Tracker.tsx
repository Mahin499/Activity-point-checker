"use client";
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { motion, MotionConfig } from "framer-motion";
import {
  House,
  ScanLine,
  Files,
  Compass,
  UserRound,
  Bell,
  Sun,
  Moon,
  BookOpen,
  ChartNoAxesCombined,
  ChevronRight,
  GraduationCap,
  Megaphone,
} from "lucide-react";

import { request } from "@/lib/browser";
import {
  type State,
  type Command,
  type Entry,
  command,
  initial,
  needsReassessment,
} from "@/lib/model";
import type {
  NptelCourse,
  NptelTrackingStatus,
  NptelViewData,
} from "@/lib/nptel";
import { calculateLedger, additional, suspicious } from "@/lib/engine";
import { groups } from "@/lib/catalog";

import Loading from "@/app/loading";
import { Logo, Modal } from "./UI";
import { IdleTimeoutGuard } from "./IdleTimeoutGuard";
import Home, { type Go, type Page } from "./Home";
import { ProfileForm, Account, SignOut } from "./Profile";
const Scanner = dynamic(() => import("./Scanner"), { loading: Loading });
const Library = dynamic(() => import("./Library"), { loading: Loading });
const Explore = dynamic(() => import("./Explore"), { loading: Loading });
const Reports = dynamic(() => import("./Reports"), { loading: Loading });
const Publish = dynamic(() => import("./Publish"), { loading: Loading });
const nav = [
  ["Home", House],
  ["Scan", ScanLine],
  ["Certificates", Files],
  ["Explore", Compass],
  ["Profile", UserRound],
] as const;
const extras = [
  ["Reports", ChartNoAxesCombined],
  ["Rule book", BookOpen],

  ["Publish", Megaphone],
] as const;
export type Save = (c: Command) => Promise<void>;
type Data = {
  state: State;
  uid: string;
  role: string;

  ai: boolean;
  ready: boolean;
  hasPassword?: boolean;
};
export default function Tracker({
  name,
  email,
  initialData,
}: {
  name: string;
  email: string;
  initialData?: Data;
}) {
  const content = useRef<HTMLElement>(null);
  const initialSnapshot = useRef(initialData);
  const [data, D] = useState<Data | undefined>(initialData),
    [page, P] = useState<Page>("Home"),
    [filter, F] = useState(""),
    [dark, T] = useState(false),
    [modal, M] = useState(""),
    [edit, E] = useState<Entry>(),
    [error, err] = useState(""),
    [warning, W] = useState(""),
    [busy, B] = useState(false),
    [offline, O] = useState(false),
    [nptel, setNptel] = useState<NptelViewData | null>(null),
    [nptelLoading, setNptelLoading] = useState(false),
    [nptelError, setNptelError] = useState(""),
    [nptelUploadCourse, setNptelUploadCourse] = useState<NptelCourse | null>(
      null,
    );
  useEffect(() => {
    T(
      localStorage.getItem("appearance") === "dark" ||
        (!localStorage.getItem("appearance") &&
          matchMedia("(prefers-color-scheme:dark)").matches),
    );
    async function load() {
      let loaded = initialSnapshot.current ?? (await request<Data>("state"));
      if (loaded.ready && loaded.state.entries.some(needsReassessment)) {
        try {
          loaded = { ...loaded, state: await request<State>("reassess", {}) };
        } catch {
          W(
            "Saved assessments could not be refreshed. Your existing records are still available.",
          );
        }
      }
      D(loaded);
    }
    if (
      !initialSnapshot.current ||
      initialSnapshot.current.state.entries.some(needsReassessment)
    ) {
      load().catch((e) => err(e.message));
    }
    const sync = () => O(!navigator.onLine);
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production")
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);
  async function refresh(){
    const result=await request<Data>("state");
    D(previous=>previous&&previous.state.revision>result.state.revision?previous:result);
  }
  useEffect(()=>{
    if(busy||offline||!data?.uid)return;
    const sync=()=>{if(!document.hidden)refresh().catch(()=>{})};
    const timer=setInterval(sync,20000);
    window.addEventListener("focus",sync);
    return ()=>{clearInterval(timer);window.removeEventListener("focus",sync)};
  },[busy,offline,data?.uid]);
  const nptelBranch = data?.state.profile?.branch || "";
  const nptelSemester = data?.state.profile?.semester || 0;
  const nptelEntriesCount = data?.state.entries.length || 0;
  const nptelRevision = data?.state.revision || 0;
  useEffect(() => {
    if (!nptelBranch || !nptelSemester) return;
    let active = true;
    setNptelLoading(true);
    setNptelError("");
    request<NptelViewData>("nptel")
      .then((res) => {
        if (active) setNptel(res);
      })
      .catch((e) => {
        if (active) setNptelError((e as Error).message);
      })
      .finally(() => {
        if (active) setNptelLoading(false);
      });
    return () => {
      active = false;
    };
  }, [nptelBranch, nptelSemester, nptelEntriesCount, nptelRevision]);

  const toggle = () => {
    T(!dark);
    localStorage.setItem("appearance", dark ? "light" : "dark");
  };
  const go: Go = (p, f = "") => {
    P(p);
    F(f);
    M("");
    E(undefined);
    if (p !== "Scan") setNptelUploadCourse(null);
    err("");
    content.current?.scrollTo({ top: 0 });
    window.scrollTo({ top: 0 });
  };
  if (!data)
    return error ? (
      <main className="center">
        <div className="glass pane stack">
          <Logo />
          <p>{error}</p>
          <button className="primary" onClick={() => location.reload()}>
            Retry
          </button>
        </div>
      </main>
    ) : (
      <Loading />
    );
  const { state, uid, role, ai, ready } = data;
  const p = state.profile;
  const save: Save = async (c) => {
    B(true);
    err("");
    try {
      const parsed = command.safeParse(c);
      if (!parsed.success)
        throw Error(
          parsed.error.issues[0].path.join(" ") +
            " · " +
            parsed.error.issues[0].message,
        );
      const result = await request<{ state: State; warning: string }>("state", {
        cmd: parsed.data,
        revision: state.revision,
      });
      W(result.warning);
      D({ ...data, state: result.state });
    } catch (e) {
      throw Error(
        e instanceof Error ? e.message : "Unable to save. Please retry.",
      );
    } finally {
      B(false);
    }
  };
  if (!p)
    return (
      <main data-dark={dark} className="center">
        <section className="glass pane stack onboarding">
          <Logo />
          <h1>Set up your profile</h1>

          {!ready && (
            <p>Ask your project owner to configure APPWRITE_API_KEY.</p>
          )}
          <ProfileForm profile={{ ...initial, name, email }} save={save} />
          <SignOut />
        </section>
        <IdleTimeoutGuard uid={data.uid} />
      </main>
    );
  const l = calculateLedger(p, state.entries);
  const issues = l.rows.filter((x) => x.status === additional).length;
  const flagged = l.rows.filter((x) => x.status === suspicious).length;
  const unread = state.notices.filter((n) => !n.seen);
  const activeNptelReminders = (nptel?.reminders || []).filter(
    (r) => !r.dismissed,
  );
  const notifications =
    p.alerts && (unread.length + activeNptelReminders.length || issues + flagged);
  async function onNptelRefresh() {
    setNptelLoading(true);
    setNptelError("");
    try {
      const syncRes = await request<{
        ok: boolean;
        error?: string;
      }>("nptel/sync", {});
      const next = await request<NptelViewData>("nptel");
      setNptel(next);
      if (!syncRes.ok && syncRes.error) setNptelError(syncRes.error);
    } finally {
      setNptelLoading(false);
    }
  }
  async function onNptelRankAi() {
    setNptelLoading(true);
    setNptelError("");
    try {
      setNptel(await request<NptelViewData>("nptel?ai=1"));
    } finally {
      setNptelLoading(false);
    }
  }
  async function onNptelBookmark(courseId: string, saved: boolean) {
    const res = await request<
      Pick<NptelViewData, "bookmarks" | "tracking" | "reminders">
    >("nptel/track", { action: "bookmark", courseId, saved });
    setNptel((cur) => (cur ? { ...cur, ...res } : cur));
  }
  async function onNptelTrack(
    courseId: string,
    status: NptelTrackingStatus | "",
    certificateEntryId?: string,
  ) {
    const res = await request<
      Pick<NptelViewData, "bookmarks" | "tracking" | "reminders">
    >("nptel/track", {
      action: "track",
      courseId,
      status,
      ...(certificateEntryId ? { certificateEntryId } : {}),
    });
    setNptel((cur) => (cur ? { ...cur, ...res } : cur));
  }
  async function onNptelDismiss(ids: string[]) {
    const res = await request<
      Pick<NptelViewData, "bookmarks" | "tracking" | "reminders">
    >("nptel/track", { action: "dismiss_reminder", ids });
    setNptel((cur) => (cur ? { ...cur, ...res } : cur));
  }
  function onNptelUpload(course: NptelCourse) {
    setNptelUploadCourse(course);
    P("Scan");
    F("nptel:" + course.id);
    M("");
    E(undefined);
    err("");
  }
  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const avatar = (
    <span className="avatar">
      {p.name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((s) => s[0])
        .join("")
        .toUpperCase()}
    </span>
  );
  const editClaim = (e: Entry) => {
    go("Scan");
    E(e);
  };
  const links = extras.filter(([n]) =>
    n === "Publish" ? role === "admin" : true,
  );
  const view = (e: Entry) => go("Certificates", e.id);
  return (
    <MotionConfig reducedMotion="user">
      <div className="shell" data-dark={dark}>
        <aside className="glass side">
          <Logo />
          <nav aria-label="Main navigation">
            {nav.map(([n, Icon]) => (
              <button
                key={n}
                type="button"
                aria-label={n}
                onClick={() => go(n)}
                aria-current={page === n ? "page" : undefined}
              >
                {page === n && (
                  <motion.span
                    aria-hidden="true"
                    className="selected"
                    layoutId="active"
                    transition={{ type: "spring", damping: 28, stiffness: 340 }}
                  />
                )}
                <Icon />
                <span>{n}</span>
              </button>
            ))}
          </nav>
          <div className="extras">
            {links.map(([n, Icon]) => (
              <button
                key={n}
                onClick={() => go(n)}
                aria-current={page === n ? "page" : undefined}
              >
                <Icon />
                {n}
              </button>
            ))}
          </div>
          <div className="spacer" />

          <button className="person" onClick={() => go("Profile")}>
            {avatar}
            <div>
              <h4>{p.name}</h4>
              <p>KTU • {p.scheme} Scheme</p>
            </div>
            <ChevronRight size={17} />
          </button>
        </aside>
        <main ref={content} className="main">
          <header>
            <div className="min-w-0">
              {page === "Home" ? (
                <>
                  <h1>
                    {greeting}, {p.name.split(" ")[0]}{" "}
                    <span className="wave">👋</span>
                  </h1>
                  <div className="subtitle">
                    <GraduationCap size={18} /> Semester {p.semester} <i />{" "}
                    {p.branch}
                  </div>
                </>
              ) : (
                <h1>
                  {page === "Scan"
                    ? edit
                      ? "Edit activity"
                      : "Scan certificate"
                    : page === "Publish"
                      ? "Manage opportunities"
                      : page}
                </h1>
              )}
            </div>
            <div className="tools">
              <button
                className="circle glass"
                aria-label="Switch appearance"
                onClick={toggle}
              >
                {dark ? <Sun /> : <Moon />}
              </button>
              <button
                aria-label="Notifications"
                className="circle glass"
                onClick={() => M("Notifications")}
              >
                <Bell />
                {!!notifications && <span className="review-count">{notifications}</span>}
              </button>
              {page !== "Scan" && (
                <button
                  className="primary quick"
                  onClick={() => go("Scan")}
                  aria-label="Scan certificate"
                >
                  <ScanLine />
                  <span>Scan certificate</span>
                </button>
              )}
              <button
                className="mobile-avatar"
                aria-label="Your profile"
                onClick={() => go("Profile")}
              >
                {avatar}
              </button>
            </div>
          </header>

          {warning && (
            <p role="alert" className="notice">
              {warning}
            </p>
          )}
          {offline && (
            <p className="notice">
              Offline. Reconnect before saving. Keep this page open.
            </p>
          )}
          {!ready && (
            <p className="notice">
              Read only. The project owner must configure the private
              transaction token.
            </p>
          )}
          <motion.div
            key={page}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22 }}
          >
            {page === "Home" && (
              <Home
                state={state}
                go={go}
                l={l}
                view={view}
                info={() => M("Activity points")}
                nptelData={nptel}
                nptelLoading={nptelLoading}
              />
            )}
            {page === "Scan" && (
              <Scanner autoSubmit
                key={edit?.id || filter}
                {...{ state, save, uid, ai, edit, filter, go }}
                nptelCourse={nptelUploadCourse}
                onNptelSaved={async (courseId, entryId) => {
                  await onNptelTrack(
                    courseId,
                    "Certificate Uploaded",
                    entryId,
                  ).catch(() => {});
                }}
              />
            )}
            {page === "Certificates" && (
              <Library
                key={filter}
                {...{
                  state,
                  save,
                  uid,
                  go,
                  editClaim,
                  filter,
                }}
              />
            )}
            {(page === "Explore" || page === "Rule book") && (
              <Explore
                {...{
                  state,
                  save,
                  go,
                  filter,
                  l,
                  ai,
                  book: page === "Rule book",
                }}
                nptelData={nptel}
                nptelLoading={nptelLoading}
                nptelError={nptelError}
                onNptelRefresh={onNptelRefresh}
                onNptelRankAi={onNptelRankAi}
                onNptelBookmark={onNptelBookmark}
                onNptelTrack={onNptelTrack}
                onNptelDismiss={onNptelDismiss}
                onNptelUpload={onNptelUpload}
              />
            )}
            {page === "Profile" && (
              <Account revision={state.revision} refresh={refresh} hasPassword={data.hasPassword}
                {...{
                  p,
                  save,
                  go,
                  dark,
                  toggle,
                  links,
                }}
              />
            )}
            {page === "Reports" && <Reports {...{ state, go, l }} />}
            {page === "Publish" && role === "admin" && (
              <Publish {...{ state, save }} />
            )}
          </motion.div>
          <footer>
            PointUp KTU · Personal tracker · Official university verification is
            separate
          </footer>
        </main>
        {busy && (
          <div className="busy" role="status">
            Saving…
          </div>
        )}
        {modal && (
          <Modal title={modal} close={() => M("")}>
            {modal === "Notifications" ? (
              <>
                {!p.alerts ? (
                  <p>Notifications disabled in Profile.</p>
                ) : (
                  <>
                    {!!issues && (
                      <button
                        className="secondary"
                        onClick={() => go("Certificates", additional)}
                      >
                        Additional evidence required · {issues}
                      </button>
                    )}
                    {!!flagged && (
                      <button
                        className="secondary"
                        onClick={() => go("Certificates", suspicious)}
                      >
                        Potentially suspicious · {flagged}
                      </button>
                    )}
                    {state.notices.map((n) => (
                      <button
                        key={n.id}
                        className="secondary"
                        onClick={() =>
                          n.activity_id
                            ? go("Certificates", n.activity_id)
                            : go("Explore", n.opportunity_id!)
                        }
                      >
                        {!n.seen && "● "}
                        {n.message}
                      </button>
                    ))}
                    {activeNptelReminders.map((r) => (
                      <button
                        key={r.id}
                        className="secondary"
                        onClick={() =>
                          r.kind === "certificate_submission" &&
                          nptel?.courses.find((c) => c.id === r.courseId)
                            ? onNptelUpload(
                                nptel.courses.find((c) => c.id === r.courseId)!,
                              )
                            : go("Explore", "nptel:" + r.courseId)
                        }
                      >
                        ● {r.message}
                      </button>
                    ))}
                    {(unread.length > 0 || activeNptelReminders.length > 0) && (
                      <button
                        className="link"
                        onClick={async () => {
                          try {
                            if (unread.length > 0) {
                              await request("notifications", {
                                ids: unread.map((n) => n.id),
                              });
                              D((current) =>
                                current
                                  ? {
                                      ...current,
                                      state: {
                                        ...current.state,
                                        notices: current.state.notices.map((n) =>
                                          unread.some((u) => u.id === n.id)
                                            ? { ...n, seen: true }
                                            : n,
                                        ),
                                      },
                                    }
                                  : current,
                              );
                            }
                            if (activeNptelReminders.length > 0) {
                              await onNptelDismiss(
                                activeNptelReminders.map((r) => r.id),
                              );
                            }
                          } catch {
                            W("Unable to mark reminders as read.");
                          }
                        }}
                      >
                        Mark all as read
                      </button>
                    )}
                    {!notifications &&
                      !state.notices.length &&
                      !activeNptelReminders.length && (
                        <p>You’re all caught up.</p>
                      )}
                  </>
                )}
              </>
            ) : modal === "Activity points" ? (
              <>
                <p>
                  {l.raw} confirmed points include {l.aiPoints} AI-checked, {l.sfaPoints} SFA-approved and{" "}
                  {l.verified} issuer-verified points. In addition,{" "}
                  {l.provisional} provisional points are awaiting review or evidence
                  (estimated progress {l.estimatedProgress} / {l.total},{" "}
                  {l.estimatedPercent}%). Provisional points are not officially
                  verified and remain subject to rule requirements and
                  applicable category limits.
                </p>
                {groups.map((g, i) => (
                  <p key={g}>
                    Group {g} · {l.groups[i]} confirmed · {l.verifiedGroups[i]}{" "}
                    issuer verified · {l.provisionalGroups[i]} provisional ·{" "}
                    {l.deficits[i]} remaining
                  </p>
                ))}
                <button className="primary" onClick={() => go("Reports")}>
                  View report
                </button>
              </>
            ) : null}
          </Modal>
        )}
        <IdleTimeoutGuard uid={data.uid} />
      </div>
    </MotionConfig>
  );
}
