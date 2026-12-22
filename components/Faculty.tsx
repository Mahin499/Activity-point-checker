"use client";
import { useEffect, useState, useCallback, useRef } from "react";
import {
  Bell,
  UserRound,
  Sun,
  Moon,
  Copy,
  LayoutDashboard,
  Files,
  ChevronRight,
  CheckCircle2,
  Clock3,
  XCircle,
  Users,
  ChartNoAxesCombined,
} from "lucide-react";
import { request } from "@/lib/browser";
import { groups, levels, byCode } from "@/lib/catalog";
import { needsLevel } from "@/lib/research";
import {
  alternatives,
  needsApprovalProof,
  type StudentSummary,
  type Portal,
  type Decision,
} from "@/lib/review";
import { Logo, Modal, Check } from "./UI";
import { SignOut } from "./Profile";
import { IdleTimeoutGuard } from "./IdleTimeoutGuard";
import { Document } from "./Document";

type Item = StudentSummary["requests"][number] & { student: StudentSummary };
const day = (value: string) =>
  new Date(Date.parse(value) + 19800000).toISOString().slice(0, 10);
const statusOf = ({ entry }: Item) =>
  entry.sfa.status === "Evidence requested" ? "Pending" : entry.sfa.status;
const tone = (status: string) =>
  status === "Approved"
    ? "verified"
    : status === "Rejected"
      ? "rejected"
      : "pending";
const term = (n: number) => (n >= 1 && n <= 8 ? "S" + n : "—");
const matches = (s: StudentSummary, q: string) =>
  [s.name, s.register, s.branch]
    .join(" ")
    .toLowerCase()
    .includes(q.toLowerCase().trim());

export default function FacultyPortal() {
  const [data, setData] = useState<Portal>(),
    [error, setError] = useState(""),
    [dark, setDark] = useState(false),
    [workspace, open] = useState(false);
  const [panel, show] = useState(""),
    [copied, copy] = useState(false),
    [query, search] = useState(""),
    [studentId, selectStudent] = useState("");
  const [tab, select] = useState("Pending"),
    [sem, semester] = useState(""),
    [group, filterGroup] = useState(""),
    [rule, filterRule] = useState(""),
    [date, filterDate] = useState("");
  const revision = useRef(0);
  const refresh = useCallback(async () => {
    const seq = ++revision.current;
    try {
      const result = await request<Portal>("faculty");
      if (revision.current === seq) {
        setData(result);
        setError("");
      }
    } catch (e) {
      if (revision.current === seq) setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    setDark(
      localStorage.getItem("appearance") === "dark" ||
        (!localStorage.getItem("appearance") &&
          matchMedia("(prefers-color-scheme:dark)").matches),
    );
    void refresh();
    const update = () => {
      if (!document.hidden) void refresh();
    };
    const timer = setInterval(update, 20000);
    window.addEventListener("focus", update);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, [refresh]);
  if (!data)
    return (
      <main className="center">
        <section className="glass pane stack">
          <Logo />
          {error ? (
            <>
              <p>{error}</p>
              <button className="primary" onClick={refresh}>
                Retry
              </button>
              <SignOut />
            </>
          ) : (
            "Loading faculty portal…"
          )}
        </section>
      </main>
    );
  const { profile: f, students, inbox } = data;
  const unread = inbox.filter((n) => !n.seen);
  const all = students
    .flatMap((student) =>
      student.requests.map((item) => ({ ...item, student })),
    )
    .sort((a, b) =>
      b.entry.sfa.submittedAt.localeCompare(a.entry.sfa.submittedAt),
    );
  const pending = all.filter((i) => statusOf(i) === "Pending");
  const approved = all.filter((i) => statusOf(i) === "Approved");
  const active = all.find((i) => i.entry.sfa.requestId === panel);
  const filtered = all.filter(
    (i) =>
      statusOf(i) === tab &&
      (!studentId || i.student.id === studentId) &&
      (matches(i.student, query) ||
        i.entry.title.toLowerCase().includes(query.toLowerCase().trim())) &&
      (!sem || i.entry.semester === +sem) &&
      (!group || i.row.group === +group) &&
      (!rule || i.entry.code === rule) &&
      (!date || day(i.entry.sfa.submittedAt) === date),
  );
  const stats = [
    ["Assigned students", students.length, Users, ""],
    ["Pending", pending.length, Clock3, "pending-ink"],
    ["Approved", approved.length, CheckCircle2, "confirmed-ink"],
    [
      "Rejected",
      all.length - pending.length - approved.length,
      XCircle,
      "danger",
    ],
    [
      "Approved points",
      approved.reduce((sum, i) => sum + i.row.points, 0),
      ChartNoAxesCombined,
      "confirmed-ink",
    ],
  ] as const;
  function navigate(verification: boolean, id = "", status = "Pending") {
    search("");
    selectStudent(id);
    semester("");
    filterGroup("");
    filterRule("");
    filterDate("");
    select(status);
    open(verification);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  const find = (
    <label>
      Search
      <input
        type="search"
        value={query}
        placeholder={
          workspace
            ? "Name, register number or activity"
            : "Name, register number or department"
        }
        onChange={(e) => search(e.target.value)}
      />
    </label>
  );
  function list(items: Item[]) {
    return items.length ? (
      items.map((i) => (
        <button
          key={i.entry.sfa.requestId}
          className="sfa-row"
          onClick={() => show(i.entry.sfa.requestId)}
        >
          <span>
            <strong>{i.entry.title}</strong>
            <small>
              {i.student.name} · {i.student.register} · {term(i.entry.semester)}
            </small>
            <small>
              Rule {i.entry.code} · {day(i.entry.sfa.submittedAt)}
            </small>
          </span>
          <span className={"badge " + tone(i.entry.sfa.status)}>
            {i.entry.sfa.status} · {i.row.points || i.row.provisional} pts
          </span>
          <ChevronRight size={16} />
        </button>
      ))
    ) : (
      <p className="hint">No requests to show.</p>
    );
  }
  return (
    <main className="sfa-shell" data-dark={dark}>
      <IdleTimeoutGuard />
      <div className="sfa-body stack">
        <div className="between">
          <Logo />
          <div className="actions">
            <button
              aria-label="Toggle appearance"
              className="circle glass"
              onClick={() => {
                setDark(!dark);
                localStorage.setItem("appearance", dark ? "light" : "dark");
              }}
            >
              {dark ? <Sun /> : <Moon />}
            </button>
            <button
              aria-label="Notifications"
              className="circle glass"
              onClick={() => show("inbox")}
            >
              <Bell />
              {!!unread.length && (
                <span className="review-count">{unread.length}</span>
              )}
            </button>
            <button
              aria-label="Faculty profile"
              className="circle glass"
              onClick={() => show("profile")}
            >
              <UserRound />
            </button>
          </div>
        </div>
        <nav aria-label="Faculty" className="glass sfa-nav">
          <button aria-pressed={!workspace} onClick={() => navigate(false)}>
            <LayoutDashboard />
            Dashboard
          </button>
          <button aria-pressed={workspace} onClick={() => navigate(true)}>
            <Files />
            Certificate Verification
            {pending.length > 0 && <b>{pending.length}</b>}
          </button>
        </nav>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {!workspace ? (
          <>
            <section className="glass pane sfa-welcome">
              <div>
                <small>Staff Faculty Advisor</small>
                <h1>{f.name}</h1>
                <p>
                  {f.department} · {f.college}
                </p>
              </div>
              <div className="sfa-code">
                <small>Student linking code</small>
                <strong>{f.code}</strong>
                <button
                  className="secondary"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(f.code);
                      copy(true);
                      setTimeout(() => copy(false), 2500);
                    } catch {
                      setError("Select and copy your code manually.");
                    }
                  }}
                >
                  <Copy size={16} />
                  {copied ? "Copied" : "Copy Code"}
                </button>
              </div>
            </section>
            <div className="sfa-stats">
              {stats.map(([label, n, Icon, color], i) => (
                <button
                  className="glass"
                  key={label}
                  onClick={() =>
                    i
                      ? navigate(true, "", i === 4 ? "Approved" : label)
                      : document.getElementById("roster")?.scrollIntoView()
                  }
                >
                  <Icon className={color} />
                  <strong className={color}>{n}</strong>
                  <small>{label}</small>
                </button>
              ))}
            </div>
            <section className="glass pane stack">
              <div className="between">
                <h2>Recent verification requests</h2>
                <button className="link" onClick={() => navigate(true)}>
                  View pending
                </button>
              </div>
              {list(all.slice(0, 5))}
            </section>
            <section id="roster" className="glass pane stack">
              <h2>Assigned students</h2>
              {find}
              <div className="sfa-roster">
                {students
                  .filter((s) => matches(s, query))
                  .map((s) => (
                    <button
                      className="stack"
                      key={s.id}
                      onClick={() => navigate(true, s.id)}
                    >
                      <span>
                        <strong>{s.name}</strong>
                        <small>
                          {s.register} · {s.branch} · {term(s.semester)}
                        </small>
                      </span>
                      <span className="actions">
                        <b className="confirmed-ink">{s.confirmed} confirmed</b>
                        <b className="pending-ink">{s.pending} pending</b>
                        <b className="danger">{s.rejected} rejected</b>
                      </span>
                      {groups.map((g, i) => (
                        <span key={g} className="sfa-group">
                          Group {g}
                          <progress max={s.target} value={s.groups[i]} />
                          {Math.min(s.groups[i], s.target)} / {s.target}
                        </span>
                      ))}
                    </button>
                  ))}
              </div>
              {!students.some((s) => matches(s, query)) && (
                <p className="hint">
                  {students.length
                    ? "No matching students."
                    : "Share your linking code with your students to get started."}
                </p>
              )}
            </section>
          </>
        ) : (
          <section className="glass pane stack">
            <h1>Certificate Verification</h1>
            <div className="sfa-nav">
              {["Pending", "Approved", "Rejected"].map((t) => (
                <button
                  key={t}
                  aria-pressed={t === tab}
                  onClick={() => select(t)}
                >
                  {t} · {all.filter((i) => statusOf(i) === t).length}
                </button>
              ))}
            </div>
            <div className="sfa-filters">
              {find}
              <label>
                Student
                <select
                  value={studentId}
                  onChange={(e) => selectStudent(e.target.value)}
                >
                  <option value="">All students</option>
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} · {s.register}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Semester
                <select value={sem} onChange={(e) => semester(e.target.value)}>
                  <option value="">All semesters</option>
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                    <option key={n} value={n}>
                      S{n}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Activity group
                <select
                  value={group}
                  onChange={(e) => filterGroup(e.target.value)}
                >
                  <option value="">All groups</option>
                  {groups.map((g, i) => (
                    <option key={g} value={i + 1}>
                      Group {g}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Category
                <select
                  value={rule}
                  onChange={(e) => filterRule(e.target.value)}
                >
                  <option value="">All categories</option>
                  {[...new Set(all.map((i) => i.entry.code))].map((c) => (
                    <option value={c} key={c}>
                      {c} · {byCode[c].name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Submitted on
                <input
                  type="date"
                  value={date}
                  onChange={(e) => filterDate(e.target.value)}
                />
              </label>
            </div>
            <button
              className="link self-start"
              onClick={() => navigate(true, "", tab)}
            >
              Clear filters
            </button>
            {list(filtered)}
          </section>
        )}
        <p className="hint">
          Advisor decisions apply to PointUp progress. Official KTU verification
          remains separate.
        </p>
        {panel === "profile" && (
          <Modal title="Faculty profile" close={() => show("")}>
            <h3>{f.name}</h3>
            <p>{f.email}</p>
            <p>
              {f.department} · {f.college}
            </p>
            <p>Faculty ID · {f.number}</p>
            {f.designation&&<p>{f.designation}</p>}<span className="badge verified">Approved · Active</span>
            <SignOut />
          </Modal>
        )}
        {panel === "inbox" && (
          <Modal title="Notifications" close={() => show("")}>
            <button
              className="secondary"
              onClick={() => {
                navigate(true);
                show("");
              }}
            >
              {pending.length} pending verifications
            </button>
            {unread.length > 0 && (
              <button
                className="link"
                onClick={async () => {
                  try {
                    await request("faculty", {
                      action: "seen",
                      ids: unread.map((n) => n.id),
                    });
                    await refresh();
                  } catch (e) {
                    setError((e as Error).message);
                    show("");
                  }
                }}
              >
                Mark all as read
              </button>
            )}
            {inbox.map((n) => (
              <p key={n.id} className={n.seen ? "hint" : "notice"}>
                {n.message}
                <small>{new Date(n.at).toLocaleString()}</small>
              </p>
            ))}
          </Modal>
        )}
        {active && (
          <Review
            key={active.entry.sfa.requestId}
            item={active}
            close={() => show("")}
            done={() => {
              show("");
              void refresh();
            }}
          />
        )}
      </div>
    </main>
  );
}
function Review({
  item,
  close,
  done,
}: {
  item: Item;
  close: () => void;
  done: () => void;
}) {
  const { student: s, entry: e, row } = item;
  const a = e.assessment,
    ai = a?.classification,
    r = e.sfa;
  const [code, choose] = useState(e.code),
    [level, setLevel] = useState(e.level),
    [reason, note] = useState(""),
    [proof, attest] = useState(false),
    [busy, setBusy] = useState(false),
    [error, report] = useState("");
  const rule = byCode[code],
    proofNeeded = needsApprovalProof(e, code);
  const [preview, show] = useState<{ confirmed: number; key: string } | null>(
    null,
  );
  const key = JSON.stringify([code, level, reason, proof]);
  async function act(action: Decision["action"], previewOnly = false) {
    setBusy(true);
    report("");
    try {
      const payload = {
        action,
        studentId: s.id,
        activityId: e.id,
        requestId: r.requestId,
        reason,
        ...(action === "approve"
          ? {
              code,
              level: needsLevel(code) ? level : "",
              approvalProof: proof,
              preview: previewOnly,
            }
          : {}),
      };
      const result = await request<{ confirmed: number }>("faculty", payload);
      if (previewOnly) show({ confirmed: result.confirmed, key });
      else done();
    } catch (ex) {
      report((ex as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={e.title} close={close}>
      <div>
        <strong>
          {s.name} · {s.register}
        </strong>
        <p>
          {s.branch} · {term(s.semester)} · Submitted {day(r.submittedAt)}
        </p>
      </div>
      <p className={"badge " + tone(r.status)}>
        {r.status} · {row.points || row.provisional} pts
      </p>
      {e.files.map((file, i) => (
        <div key={file.id}>
          <small>
            {i ? "Supporting evidence" : "Original certificate · Open to zoom"}
          </small>
          <Document uid={s.id} requestId={r.requestId} file={file} />
        </div>
      ))}
      <div className="sfa-facts">
        {Object.entries({
          Organiser: e.organizer,
          Issuer: e.issuer,
          "Activity dates": [e.date, e.end].filter(Boolean).join(" – "),
          Holder: e.holder,
          Outcome: [e.outcome, e.result, e.rank].filter(Boolean).join(" · "),
          "AI level": r.originalLevel,
          "Web research level": a?.research?.level,
          "Recorded level": e.level,
          "Certificate issued": e.issued,
          Duration: [
            e.hours && e.hours + " hours",
            e.days && e.days + " days",
            e.working && e.working + " working days",
            e.months && e.months + " months",
          ]
            .filter(Boolean)
            .join(" · "),
          "Printed level": ai?.reported,
          "Supporting level": ai?.supportingLevel,
          "AI estimate": r.estimated + " pts · Rule " + r.originalCode,
          ["Rule " + e.code + " remaining"]:
            (row.remaining ?? "Unknown") + " pts",
          "Group remaining":
            Math.max(0, s.target - s.groups[row.group - 1]) + " pts",
          "Evidence notes": e.notes,
        }).map(([k, v]) => (
          <div key={k}>
            <small>{k}</small>
            {v || "Unconfirmed"}
          </div>
        ))}
      </div>
      <div className="notice">
        <b>Why review is needed</b>
        <p>{r.requirement}</p>
      </div>
      <h3>AI assessment and research</h3>
      <p>{ai?.reason || "No classification explanation available."}</p>
      <p>{a?.referenceNote}</p>
      <p>
        {a?.research?.reason || "No independent scope evidence available."}{" "}
        {a?.research?.status} {a?.research?.confidence}
      </p>
      {a?.research?.sources.map((src) => (
        <div key={src.url}>
          <a className="link" target="_blank" rel="noreferrer" href={src.url}>
            {src.title || src.url}
          </a>
          <p>{src.evidence}</p>
        </div>
      ))}
      <p className="hint">
        AI estimates do not establish authenticity. Check the original documents
        and handbook before confirming.
      </p>
      {r.status === "Pending" && (
        <>
          <label>
            Activity category
            <select
              value={code}
              onChange={(evt) => {
                choose(evt.target.value);
                attest(false);
              }}
            >
              {alternatives(e).map((c) => (
                <option key={c} value={c}>
                  {c} · {byCode[c].name}
                </option>
              ))}
            </select>
          </label>
          {needsLevel(code) && (
            <label>
              Evidence-supported level
              <select
                value={level}
                onChange={(evt) => setLevel(evt.target.value)}
              >
                <option value="">Select level</option>
                {levels.map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
            </label>
          )}
        </>
      )}
      <div className="notice">
        <b>
          Group {groups[rule.group - 1]} · Rule {code} · {rule.name}
        </b>
        <p>{rule.evidence}</p>
        <small>
          {r.ruleVersion} · Handbook p. {rule.page} · PDF p. {rule.pdf} · Cap{" "}
          {rule.cap ?? "Unconfirmed"}
        </small>
      </div>
      {r.status === "Pending" ? (
        <>
          {proofNeeded && (
            <Check checked={proof} onChange={() => attest(!proof)}>
              I checked evidence that KTU organized or approved this specific
              activity.
            </Check>
          )}
          <label>
            Decision notes
            <textarea
              value={reason}
              onChange={(evt) => note(evt.target.value)}
              maxLength={1000}
              placeholder="Required for corrections, approval evidence, rejection or evidence requests"
            />
          </label>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {preview?.key === key ? (
            <button
              className="primary"
              disabled={busy}
              onClick={() => act("approve")}
            >
              Approve · {preview.confirmed} pts
            </button>
          ) : (
            <button
              className="primary"
              disabled={busy}
              onClick={() => act("approve", true)}
            >
              Review approval points
            </button>
          )}
          <div className="actions">
            <button
              className="secondary"
              disabled={busy}
              onClick={() => act("evidence")}
            >
              Request additional evidence
            </button>
            <button
              className="secondary danger"
              disabled={busy}
              onClick={() => act("reject")}
            >
              Reject
            </button>
          </div>
        </>
      ) : (
        <div className="notice">
          <b>
            {r.status} · {r.reviewer}
          </b>
          <p>{r.reason}</p>
          <p>{r.reviewedAt && new Date(r.reviewedAt).toLocaleString()}</p>
          {r.status === "Evidence requested" && (
            <p>Waiting for the student to attach evidence.</p>
          )}
        </div>
      )}
    </Modal>
  );
}
