"use client";
import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { ShieldCheck, Clock3, Moon, Sun } from "lucide-react";
import { request } from "@/lib/browser";
import type { Application } from "@/lib/faculty-registration";
import { Field, Logo, Check } from "./UI";
import { SignOut } from "./Profile";
import { IdleTimeoutGuard } from "./IdleTimeoutGuard";

type Summary = Pick<Application, "profile" | "status" | "reason">;
const labels = {
  name: "Full name",
  college: "College name",
  department: "Department",
  designation: "Designation",
  number: "Faculty identification number",
};
const keys = Object.keys(labels) as (keyof typeof labels)[];
export default function Registration({
  mode,
  email = "",
  hasPassword,
  application,
}: {
  mode: "admin" | "applicant" | "blocked";
  email?: string;
  hasPassword?: boolean;
  application?: Summary;
}) {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const saved = localStorage.getItem("appearance");
    setDark(
      saved
        ? saved === "dark"
        : matchMedia("(prefers-color-scheme:dark)").matches,
    );
  }, []);
  return (
    <main className="center" data-dark={dark}>
      <IdleTimeoutGuard />
      <motion.section
        className="glass pane stack registration"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <div className="between">
          <Logo />
          <button
            className="circle glass"
            aria-label="Toggle appearance"
            onClick={() => {
              localStorage.setItem("appearance", dark ? "light" : "dark");
              setDark(!dark);
            }}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
        </div>
        {mode === "blocked" ? (
          <p role="alert">
            Your verified email has changed. Contact your administrator to
            review your account.
          </p>
        ) : mode === "admin" ? (
          <ApprovalQueue />
        ) : application ? (
          <Status application={application} />
        ) : (
          <Details email={email} hasPassword={hasPassword} />
        )}
        <SignOut />
      </motion.section>
    </main>
  );
}
function Details({
  email,
  hasPassword,
}: {
  email: string;
  hasPassword?: boolean;
}) {
  const [fields, set] = useState({
    name: "",
    college: "",
    department: "",
    designation: "",
    number: "",
  });
  const [password, change] = useState(""),
    [confirm, repeat] = useState(""),
    [busy, working] = useState(false),
    [error, report] = useState("");
  return (
    <form
      className="stack"
      onSubmit={async (event) => {
        event.preventDefault();
        if (password !== confirm) {
          report("Passwords do not match.");
          return;
        }
        working(true);
        report("");
        try {
          await request("faculty/application", {
            ...fields,
            ...(!hasPassword ? { password, confirm } : {}),
          });
          location.replace("/faculty");
        } catch (e) {
          report((e as Error).message);
          working(false);
        }
      }}
    >
      <div>
        <span className="badge verified">Step 2 of 2 · Email verified</span>
        <h1>Faculty registration</h1>
      </div>
      <Field
        label="Verified email"
        readOnly
        value={email}
        onChange={() => {}}
      />
      <div className="form-grid">
        {keys.map((k) => (
          <Field
            key={k}
            label={labels[k]}
            required
            value={fields[k]}
            maxLength={k === "college" ? 200 : k === "number" ? 64 : 120}
            autoComplete={
              k === "name"
                ? "name"
                : k === "college"
                  ? "organization"
                  : k === "designation"
                    ? "organization-title"
                    : "off"
            }
            onChange={(value) => set({ ...fields, [k]: value })}
          />
        ))}
      </div>
      {!hasPassword && (
        <div className="form-grid">
          <Field
            label="Password"
            type="password"
            required
            minLength={8}
            maxLength={200}
            autoComplete="new-password"
            value={password}
            onChange={change}
          />
          <Field
            label="Confirm password"
            type="password"
            required
            minLength={8}
            maxLength={200}
            autoComplete="new-password"
            value={confirm}
            onChange={repeat}
          />
        </div>
      )}
      <p className="hint">
        Use the college name and staff ID on your appointment record. An
        authorized administrator will verify them before you can review
        certificates.
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button disabled={busy} className="primary">
        {busy ? "Submitting…" : "Submit for approval"}
      </button>
    </form>
  );
}
function ProfileSummary({ profile: p }: { profile: Application["profile"] }) {
  return (
    <div>
      <h3>{p.name}</h3>
      <p>{p.email}</p>
      <p>
        {p.designation} · {p.department}
      </p>
      <p>{p.college}</p>
      <strong>Faculty ID · {p.number}</strong>
    </div>
  );
}
function Status({ application: a }: { application: Summary }) {
  const router = useRouter();
  useEffect(() => {
    if (a.status === "Approved") {
      location.reload();
      return;
    }
    if (a.status !== "Pending") return;
    const check = () => {
      if (!document.hidden) router.refresh();
    };
    const id = setInterval(check, 15000);
    window.addEventListener("focus", check);
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", check);
    };
  }, [a.status, router]);
  return (
    <>
      <span className="badge verified">
        <ShieldCheck size={15} /> Email verified
      </span>
      <h1>
        {a.status === "Pending"
          ? "Awaiting administrator approval"
          : a.status === "Rejected"
            ? "Application rejected"
            : "Opening portal…"}
      </h1>
      <ProfileSummary profile={a.profile} />
      {a.status === "Pending" ? (
        <p className="notice">
          Your application is under review. Your portal and SFA linking code
          will appear here once approved. You can sign out and return later.
        </p>
      ) : (
        <>
          <p className="error">{a.reason}</p>
          <p>Contact your administrator if these details need correction.</p>
        </>
      )}
    </>
  );
}
function ApprovalQueue() {
  const [rows, setRows] = useState<Application[]>(),
    [error, report] = useState(""),
    [message, note] = useState("");
  const refresh = useCallback(async () => {
    try {
      setRows(await request<Application[]>("faculty/admin"));
      report("");
    } catch (e) {
      report((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => {
      if (!document.hidden) void refresh();
    }, 20000);
    return () => clearInterval(timer);
  }, [refresh]);
  return (
    <>
      <span className="badge verified">
        <ShieldCheck size={15} /> Registration administrator
      </span>
      <div className="between">
        <h1>Faculty applications</h1>
        <button className="link" onClick={refresh}>
          Refresh
        </button>
      </div>
      <p>
        Check the institutional staff directory or appointment record
        independently. Email verification alone only confirms access to an
        inbox.
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="notice">
          {message}
        </p>
      )}
      {!rows ? (
        "Loading…"
      ) : !rows.length ? (
        <p>No pending applications.</p>
      ) : (
        rows.map((app) => (
          <ApplicationCard
            key={app.id}
            app={app}
            reviewed={(status) => {
              setRows((current) => current?.filter((r) => r.id !== app.id));
              note(app.profile.name + " · " + status);
              void refresh();
            }}
          />
        ))
      )}
    </>
  );
}
function ApplicationCard({
  app,
  reviewed,
}: {
  app: Application;
  reviewed: (status: string) => void;
}) {
  const [checked, check] = useState(false),
    [reason, note] = useState(""),
    [busy, working] = useState(false),
    [error, report] = useState("");
  async function decide(action: "approve" | "reject") {
    working(true);
    report("");
    try {
      const result = await request<{ status: string }>("faculty/admin", {
        action,
        id: app.id,
        uid: app.uid,
        reason,
        checked,
      });
      reviewed(result.status);
    } catch (e) {
      report((e as Error).message);
      working(false);
    }
  }
  return (
    <article className="stack review-box">
      <span className="badge pending">
        <Clock3 size={15} /> {new Date(app.submittedAt).toLocaleDateString()}
      </span>
      <ProfileSummary profile={app.profile} />
      <Check checked={checked} onChange={() => check(!checked)}>
        I verified this person’s identity, staff ID, college and appointment
        against institutional records.
      </Check>
      <label>
        Decision notes
        <textarea
          value={reason}
          onChange={(e) => note(e.target.value)}
          maxLength={600}
          placeholder="Required for rejection. Visible to the applicant."
        />
      </label>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="actions">
        <button
          className="primary"
          disabled={!checked || busy}
          onClick={() => decide("approve")}
        >
          Approve faculty
        </button>
        <button
          className="secondary danger"
          disabled={busy || !reason.trim()}
          onClick={() => decide("reject")}
        >
          Reject
        </button>
      </div>
    </article>
  );
}
