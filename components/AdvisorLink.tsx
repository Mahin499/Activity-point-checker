import { useEffect, useState } from "react";
import { request } from "@/lib/browser";
import type { Advisor } from "@/lib/review";
export default function AdvisorLink({
  revision,
  refresh,
}: {
  revision: number;
  refresh: () => Promise<void>;
}) {
  const [linked, setLinked] = useState<Advisor | null>(),
    [found, setFound] = useState<Advisor>(),
    [code, setCode] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    request<Advisor | null>("sfa")
      .then((data) => {
        if (live) setLinked(data);
      })
      .catch((e) => setError(e.message));
    return () => {
      live = false;
    };
  }, [revision]);
  async function submit() {
    setBusy(true);
    setError("");
    try {
      const f = await request<Advisor>("sfa", {
        action: found ? "link" : "verify",
        code,
      });
      if (found) {
        setLinked(f);
        await refresh();
      } else setFound(f);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const f = linked || found;
  return (
    <div className="stack">
      <h2>Staff Faculty Advisor</h2>
      <span className={linked ? "badge verified" : "badge pending"}>
        {linked
          ? "Connected"
          : linked === undefined
            ? "Checking connection…"
            : found
              ? "Verified · Confirm to connect"
              : "Not connected"}
      </span>
      {linked === null && (
        <label>
          Enter SFA number / code
          <input
            value={code}
            placeholder="SFA-…"
            maxLength={64}
            disabled={busy}
            onChange={(e) => {
              setCode(e.target.value);
              setFound(undefined);
              setError("");
            }}
          />
        </label>
      )}
      {f && (
        <div className="notice">
          <strong>
            {f.name} · {f.number}
          </strong>
          <p>
            {f.designation&&f.designation+" · "}{f.department} · {f.college}
          </p>
        </div>
      )}
      {linked === null && (
        <button
          className="primary"
          disabled={busy || !code.trim()}
          onClick={submit}
        >
          {busy ? "Checking…" : found ? "Confirm connection" : "Verify code"}
        </button>
      )}
      <p className="hint">
        Your advisor can see your point totals and review submitted certificates
        and supporting documents. Pending and future requests are routed
        automatically. Contact your college for reassignment.
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </div>
  );
}
