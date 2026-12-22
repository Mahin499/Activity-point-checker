import AdvisorLink from "./AdvisorLink";
import { useState } from "react";
import { programmes, semesterLimit, type Profile } from "@/lib/model";
import { targets } from "@/lib/catalog";
import { Check, Field, Select, semesters } from "./UI";
import type { Save } from "./Tracker";
import type { Go, Page } from "./Home";
import { type LucideIcon, LogOut } from "lucide-react";
import {
  broadcastSignOut,
  clearAuthenticatedBrowserCaches,
} from "./IdleTimeoutGuard";
export function ProfileForm({
  profile,
  save,
}: {
  profile: Profile;
  save: Save;
}) {
  const [p, S] = useState(profile),
    [msg, M] = useState("");
  const field = (
    k: "name" | "register" | "branch" | "admission" | "graduation",
    label: string,
    type = "text",
  ) => (
    <Field
      label={label}
      type={type}
      required
      value={p[k]}
      onChange={(v) => S({ ...p, [k]: v })}
    />
  );
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        M("");
        try {
          await save({ action: "profile", profile: p });
          M("Profile saved.");
        } catch (e) {
          M((e as Error).message);
        }
      }}
    >
      <div className="form-grid">
        {field("name", "Student name")}
        <Field
          label="Verified email"
          readOnly
          value={p.email || ""}
          onChange={() => {}}
        />
        {field("register", "KTU registration number")}
        <Field
          label="College"
          list="college-names"
          required
          value={p.college}
          onChange={(college) => S({ ...p, college })}
        />
        <datalist id="college-names">
          <option value="Adi Shankara Institute of Engineering and Technology, Kalady">
            ASIET
          </option>
        </datalist>
        <Field
          label="Branch / Department"
          list="branch-names"
          required
          value={p.branch}
          onChange={(branch) => S({ ...p, branch })}
        />
        <datalist id="branch-names">
          <option value="Computer Science and Engineering (CSE)" />
          <option value="Electronics and Communication Engineering (ECE)" />
          <option value="Electrical and Electronics Engineering (EEE)" />
          <option value="Mechanical Engineering (ME)" />
          <option value="Civil Engineering (CE)" />
          <option value="Information Technology (IT)" />
          <option value="Artificial Intelligence & Data Science (AI & DS)" />
          <option value="Electronics & Instrumentation Engineering" />
          <option value="Aerospace Engineering" />
          <option value="Chemical Engineering" />
          <option value="Biotechnology / Biomedical Engineering" />
        </datalist>
        <Select
          label="Programme"
          value={p.programme}
          options={[...programmes]}
          onChange={(value) => {
            const programme = programmes.find((x) => x === value)!;
            S({
              ...p,
              programme,
              semester: Math.min(p.semester, semesterLimit(programme)),
            });
          }}
        />
        <Select
          label="Semester"
          value={p.semester}
          options={semesters(p.programme)}
          onChange={(n) => S({ ...p, semester: +n })}
        />
        <Select
          label="Student category"
          value={p.category}
          options={Object.keys(targets)}
          onChange={(category) =>
            S({ ...p, category: category as Profile["category"] })
          }
        />
        <Field
          label="Curriculum scheme"
          value={p.scheme}
          readOnly
          onChange={() => {}}
        />
        {field("admission", "Admission date", "date")}
        {field("graduation", "Programme end date", "date")}
      </div>
      <Check checked={p.alerts} onChange={(alerts) => S({ ...p, alerts })}>
        Show in-app assessment and deadline reminders
      </Check>
      {profile.register && (
        <p className="hint">
          Changes to your name or programme recalculate certificate eligibility.
        </p>
      )}
      {msg && <p role="status">{msg}</p>}
      <button className="primary self-start">Save profile</button>
    </form>
  );
}
export function Account({
  revision,
  refresh,
  hasPassword = true,
  p,
  save,
  toggle,
  dark,
  links,
  go,
}: {
  p: Profile;
  revision: number;
  refresh: () => Promise<void>;
  hasPassword?: boolean;
  save: Save;
  toggle: () => void;
  dark: boolean;
  links: readonly (readonly [Page, LucideIcon])[];
  go: Go;
}) {
  return (
    <div className="split">
      <section className="glass pane stack">
        <h2>Academic details</h2>
        <ProfileForm profile={p} save={save} />
      </section>
      <section className="glass pane stack">
        <AdvisorLink revision={revision} refresh={refresh}/><hr/><h2>Settings</h2>
        <Check checked={dark} onChange={toggle}>
          Dark appearance
        </Check>
        {links.map(([n, Icon]) => (
          <button className="secondary" key={n} onClick={() => go(n)}>
            <Icon />
            {n}
          </button>
        ))}
        <>
          {!hasPassword && (
            <p className="notice">
              This account signed in with Email OTP and does not have a password
              yet. Verify your email below to set a password for browser
              autofill and faster sign in.
            </p>
          )}
          <a className={hasPassword ? "secondary" : "primary"} href="/login?reset=1">
            {hasPassword ? "Set / change password" : "Set password"}
          </a>
          <SignOut />{" "}
        </>

        <h3>Privacy</h3>
        <p className="hint">
          Documents stay in your private Appwrite storage until removed. Groq
          receives the attached documents only after consent. For competitions,
          the app searches public event details and withholds personal
          identifiers. On-device OCR sends nothing to Groq. Retain original
          certificates for official university verification.
        </p>
      </section>
    </div>
  );
}

export function SignOut() {
  const [error, E] = useState("");
  return (
    <>
      {" "}
      <button
        className="secondary"
        onClick={async () => {
          try {
            const res = await fetch("/api/auth/session", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: "sign-out" }),
              cache: "no-store",
            });
            if (!res.ok) throw Error("Could not sign out. Try again.");
            broadcastSignOut("manual");
            await clearAuthenticatedBrowserCaches();
            location.replace("/login");
          } catch (err) {
            E(err instanceof Error ? err.message : "Could not sign out.");
          }
        }}
      >
        <LogOut />
        Sign out
      </button>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
