import { useEffect, useState } from "react";
import { RefreshCw, ShieldCheck } from "lucide-react";
import { request } from "@/lib/browser";
import type { GroqStatusSnapshot } from "@/lib/groq-manager";
import { eventSchema, type State, today } from "@/lib/model";
import type { Save } from "./Tracker";

export default function Publish({ state, save }: { state: State; save: Save }) {
  const [msg, M] = useState(""),
    [groqStatus, setGroqStatus] = useState<(GroqStatusSnapshot & { eventChecker?: GroqStatusSnapshot }) | null>(null),
    [statusErr, setStatusErr] = useState(""),
    [loadingStatus, setLoadingStatus] = useState(false),
    [text, T] = useState(
      JSON.stringify(
        {
          title: "",
          organizer: "",
          code: "",
          points: 0,
          place: "",
          district: "",
          mode: "Online",
          source: "",
          link: "",
          deadline: "",
          start: "",
          checked: today(),
          conditions: "",
          hours: 1,
          fee: "",
          list: "",
        },
        null,
        2,
      ),
    );

  async function loadGroqStatus() {
    setLoadingStatus(true);
    setStatusErr("");
    try {
      setGroqStatus(await request<GroqStatusSnapshot & { eventChecker?: GroqStatusSnapshot }>("admin/groq"));
    } catch (e) {
      setStatusErr((e as Error).message);
    } finally {
      setLoadingStatus(false);
    }
  }

  useEffect(() => {
    void loadGroqStatus();
  }, []);

  const badgeClass = (s: string) =>
    s === "active"
      ? "badge open"
      : s === "standby"
        ? "badge verified"
        : s === "invalid"
          ? "badge rejected"
          : "badge";

  return (
    <div className="stack">
      <section className="glass pane stack">
        <div className="between flex-wrap">
          <div className="between">
            <ShieldCheck size={20} className="blue" />
            <h2>PointUp AI Service Monitor</h2>
          </div>
          <button
            type="button"
            className="secondary"
            disabled={loadingStatus}
            onClick={loadGroqStatus}
          >
            <RefreshCw className={loadingStatus ? "spin" : ""} />
            {loadingStatus ? "Checking…" : "Refresh status"}
          </button>
        </div>
        {statusErr && <p className="error">{statusErr}</p>}
        {groqStatus && (
          <div className="stack">
            <div className="cards">
              <article className="notice stack" style={{ gap: 6 }}>
                <h4>Primary credential</h4>
                <div className="between">
                  <b>{groqStatus.primary.label}</b>
                  <span className={badgeClass(groqStatus.primary.status)}>
                    {groqStatus.primary.status}
                  </span>
                </div>
                <p className="hint">
                  {groqStatus.primary.configured
                    ? `Configured (${groqStatus.primary.lastFour})`
                    : "Not configured"}
                </p>
                {groqStatus.primary.invalidReason && (
                  <p className="hint">{groqStatus.primary.invalidReason}</p>
                )}
              </article>

              <article className="notice stack" style={{ gap: 6 }}>
                <h4>Backup credentials</h4>
                {groqStatus.backups.map((b) => (
                  <div key={b.slot} className="between">
                    <span className="hint">
                      {b.label} {b.configured ? `(${b.lastFour})` : ""}
                    </span>
                    <span className={badgeClass(b.status)}>{b.status}</span>
                  </div>
                ))}
              </article>

              <article className="notice stack" style={{ gap: 6 }}>
                <h4>Requests &amp; quota</h4>
                <p className="hint">
                  Successful: <b>{groqStatus.metrics.successfulRequests}</b> ·
                  Failed: <b>{groqStatus.metrics.failedRequests}</b> · Rate-limited:{" "}
                  <b>{groqStatus.metrics.rateLimitedRequests}</b>
                </p>
                <p className="hint">
                  Requests quota:{" "}
                  {groqStatus.quota.remainingRequests
                    ? `${groqStatus.quota.remainingRequests} / ${groqStatus.quota.limitRequests || "?"} (reset ${groqStatus.quota.resetRequests || "—"})`
                    : "Awaiting response headers"}
                </p>
                <p className="hint">
                  Tokens quota:{" "}
                  {groqStatus.quota.remainingTokens
                    ? `${groqStatus.quota.remainingTokens} / ${groqStatus.quota.limitTokens || "?"} (reset ${groqStatus.quota.resetTokens || "—"})`
                    : "Awaiting response headers"}
                </p>
                <p className="hint">
                  Estimated retry time:{" "}
                  {groqStatus.metrics.estimatedRetryAt
                    ? new Date(groqStatus.metrics.estimatedRetryAt).toLocaleString("en-IN")
                    : "Available now"}
                </p>
                <p className="hint">
                  Last successful request:{" "}
                  {groqStatus.metrics.lastSuccessAt
                    ? new Date(groqStatus.metrics.lastSuccessAt).toLocaleString("en-IN")
                    : "None recorded yet"}
                </p>
              </article>
            </div>
            <p className="hint">
              Active models · Vision: {groqStatus.models.visionModel} · Text:{" "}
              {groqStatus.models.textModel} · Search:{" "}
              {groqStatus.models.searchModel}
            </p>
            {groqStatus.eventChecker && (
              <p className="hint">
                Event Point Checker AI · Key:{" "}
                {groqStatus.eventChecker.primary.configured
                  ? `${groqStatus.eventChecker.primary.status} (${groqStatus.eventChecker.primary.lastFour})`
                  : "missing"}{" "}
                · Success: <b>{groqStatus.eventChecker.metrics.successfulRequests}</b>{" "}
                · Failed: <b>{groqStatus.eventChecker.metrics.failedRequests}</b>
              </p>
            )}
          </div>
        )}
      </section>

      <section className="glass pane stack">
        <h2>Curated listings</h2>
        <p>
          Check the official page, eligibility, scope, links and dates before
          publishing. Include an approval list reference for courses. Listings
          require a recheck every 30 days.
        </p>
        <label>
          Import or edit one JSON listing
          <textarea rows={18} value={text} onChange={(e) => T(e.target.value)} />
        </label>
        <button
          className="primary"
          onClick={async () => {
            try {
              const event = eventSchema.parse({
                id: crypto.randomUUID(),
                ...JSON.parse(text),
              });
              await save({ action: "publish", event });
              M("Published.");
              T(JSON.stringify(event, null, 2));
            } catch (e) {
              M((e as Error).message);
            }
          }}
        >
          Verify and publish
        </button>
        <p>{msg}</p>
        {state.events.map((e) => (
          <div key={e.id} className="between">
            <button
              className="link"
              onClick={() => T(JSON.stringify(e, null, 2))}
            >
              {e.title}
            </button>
            <button
              className="danger"
              onClick={() => {
                if (confirm("Withdraw this listing and its bookmarks?"))
                  save({ action: "withdraw", id: e.id }).catch((e) =>
                    M(e.message),
                  );
              }}
            >
              Withdraw
            </button>
          </div>
        ))}
      </section>
    </div>
  );
}
