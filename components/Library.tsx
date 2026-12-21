import {closed} from "@/lib/review";
import { EventEvidence } from "./EventEvidence";
import { needsLevel } from "@/lib/research";
import { useState } from "react";
import { PenLine, Trash2, Plus } from "lucide-react";
import { groups, byCode, rules } from "@/lib/catalog";
import {
  calculateLedger,
  statuses,
  assessmentLabel,
  categoryRemaining,
} from "@/lib/engine";
import type { Entry, State } from "@/lib/model";

import { Modal, Select, Field, dateText, semesters } from "./UI";
import type { Save } from "./Tracker";
import { Badge, RecordIcon, type Go } from "./Home";
import { Document } from "./Document";

export default function Library({
  state,
  uid,
  save,
  editClaim,
  go,
  filter,
}: {
  state: State;
  uid: string;
  save: Save;
  editClaim: (x: Entry) => void;
  go: Go;
  filter: string;
}) {
  const [group, G] = useState(["1", "2", "3"].includes(filter) ? filter : ""),
    [sem, S] = useState(""),
    [code, C] = useState(""),
    [query, Q] = useState(""),
    [status, T] = useState((filter==="Confirmed"||statuses.some((x) => x === filter)) ? filter : ""),
    [date, D] = useState("");
  const [id, I] = useState(filter),
    [error, E] = useState("");
  const source = state;
  const l = source?.profile
    ? calculateLedger(source.profile, source.entries)
    : null;
  const item = source?.entries.find((e) => e.id === id),
    row = l?.rows.find((e) => e.id === id);
  const records =
    source?.entries.filter(
      (e, i) =>
        [e.title, e.organizer, e.serial, e.date]
          .join(" ")
          .toLowerCase()
          .includes(query.toLowerCase()) &&
        (!date || date === e.date) &&
        (!group || l?.rows[i].group === +group) &&
        (!sem || +sem === e.semester) &&
        (!code || code === e.code) &&
        (!status || (status==="Confirmed" && !!l?.rows[i].points) ||
          status === l?.rows[i].status ||
          (status !== filter &&
            status === assessmentLabel(l?.rows[i].status || ""))),
    ) || [];
  const rule = item && byCode[item.code];
  return (
    <div className="stack">
      {error && !item && <p className="error">{error}</p>}
      <section className="glass pane stack">
        <div className="between">
          <h2>
            {records.length} {records.length === 1 ? "activity" : "activities"}
          </h2>

          <button className="link" onClick={() => go("Scan")}>
            <Plus size={17} />
            Add activity
          </button>
        </div>
        <div className="filters">
          <Field
            label="Search"
            placeholder="Title, issuer or ID"
            value={query}
            onChange={Q}
          />
          <Select
            label="Group"
            value={group}
            options={groups.map(
              (g, i) => [String(i + 1), "Group " + g] as [string, string],
            )}
            empty="All groups"
            onChange={G}
          />
          <Select
            label="Semester"
            options={semesters(source?.profile?.programme ?? "B.Tech")}
            value={sem}
            empty="All semesters"
            onChange={S}
          />
          <Select
            label="Status"
            options={["Confirmed",...statuses.filter((s, i) => i < 4 || s.startsWith("SFA") || s === filter)]}
            value={status}
            empty="All statuses"
            onChange={T}
          />
          <Select
            label="Category"
            options={rules.map(
              (r) => [r.code, r.code + " " + r.name] as [string, string],
            )}
            value={code}
            empty="All categories"
            onChange={C}
          />
          <Field label="Event date" type="date" value={date} onChange={D} />
        </div>
      </section>
      <div className="cards">
        {records.map((e) => {
          const score = l!.rows.find((x) => x.id === e.id)!;
          return (
            <button
              className="glass pane stack record"
              key={e.id}
              onClick={() => {
                I(e.id);
                E("");
              }}
            >
              <div className="between">
                {e.files[0] ? (
                  <Document file={e.files[0]} uid={uid} thumb />
                ) : (
                  <RecordIcon e={e} />
                )}
                <Badge status={e.sfa?.status==="Evidence requested"?"Evidence requested":score.status} />
              </div>
              <div>
                <h3>{e.title}</h3>
                <p className="hint">
                  {e.organizer} · {dateText(e.date)}
                </p>
              </div>
              <div className="between">
                <p>
                  S{e.semester} ·{" "}
                  {score.group
                    ? "Group " + groups[score.group - 1] + " · " + e.code
                    : "Unclassified"}
                </p>
                <b className={score.points?"confirmed-ink":score.provisional?"pending-ink":""}>
                  {score.points
                    ? score.points + " pts"
                    : score.provisional
                      ? score.provisional + " prov. pts"
                      : "0 pts"}
                </b>
              </div>
            </button>
          );
        })}
      </div>
      {!records.length && (
        <div className="glass empty">
          No matching activities. Try different filters or add a certificate.
        </div>
      )}
      {item && row && (
        <Modal
          title={item.title}
          close={() => {
            I("");
            E("");
          }}
        >
          <div className="between">
            <h3>
              {row.points
                ? row.points + " pts"
                : row.provisional
                  ? row.provisional + " provisional pts"
                  : "0 pts"}{" "}
              · {row.group ? "Group " + groups[row.group - 1] : "Unassigned"}
            </h3>
            <Badge status={row.status} />
            {assessmentLabel(row.status) !== row.status && <p>{row.status}</p>}
          </div>
          <p>
            {item.organizer} · {dateText(item.date)} · S{item.semester}
          </p>
          {rule && (
            <>
              <h3>
                {rule.code} · {rule.name}
              </h3>
              <p className="hint">
                Handbook p. {rule.page} · PDF p. {rule.pdf} · Base {row.raw} ·
                Cap {rule.cap ?? "unconfirmed"}
              </p>
              <p>{rule.evidence}</p>
            </>
          )}
          {item.sfa&&<section className="notice">
          <b>SFA · {item.sfa.status} {item.sfa.reviewer&&" · "+item.sfa.reviewer}</b>
          {item.sfa.reviewedAt&&<p>{new Date(item.sfa.reviewedAt).toLocaleString()}</p>}
          {item.sfa.status==="Evidence requested"&&<p>Use Edit to add the requested evidence and recheck.</p>}
          {item.sfa.reason&&item.sfa.reason!==row.reason&&<p>{item.sfa.reason}</p>}
          </section>}
          <p className="notice">{row.reason}</p>
          {needsLevel(item.code) && (
            <EventEvidence
              assessment={item.assessment}
              potential={row.potential}
              provisional={row.provisional}
              range={row.range}
              code={item.code}
              entry={item}
              profileCollege={source.profile?.college || ""}
              effectiveLevel={item.level}
            />
          )}
          {item.outcome && (
            <p>
              Outcome · {item.outcome} {item.rank && " · " + item.rank}
            </p>
          )}
          {rule && (
            <p>
              Category remaining before saving ·{" "}
              {item.assessment?.before ??
                categoryRemaining(
                  source.profile!,
                  source.entries.filter((x) => x.id !== item.id),
                  item.code,
                ) ??
                "Unconfirmed"}
              <br />
              Category remaining after saving ·{" "}
              {item.assessment?.after ?? row.remaining ?? "Unconfirmed"}
              {row.provisional > 0 && row.estimatedRemaining !== null
                ? ` (est. ${row.estimatedRemaining} after provisional)`
                : ""}
            </p>
          )}
          {row.provisional > 0 && (
            <p className="hint">
              Provisional points are not officially verified. Use Edit to attach
              the missing evidence and recheck eligibility.
            </p>
          )}
          {item.assessment && <p>{item.assessment.referenceNote}</p>}
          <p className="hint">
            Personal tracker only. AI assessment cannot prove authenticity.
            Official university verification is separate.
          </p>
          <details>
            <summary>Submitted information</summary>
            {Object.entries(item)
              .filter(
                ([key, val]) =>
                  ![
                    "id",
                    "proof",
                    "approved",
                    "uncertain",
                    "assessment","sfa",
                    "files",
                  ].includes(key) && val !== "",
              )
              .map(([key, val]) => (
                <p className="hint" key={key}>
                  <b>{key}</b> · {String(val)}
                </p>
              ))}
          </details>
          {item.files.length ? (
            item.files.map((f) => <Document uid={uid} key={f.id} file={f} />)
          ) : (
            <p className="hint">Manual record. No file attached.</p>
          )}
          {error && <p className="error">{error}</p>}
          <div className="actions">
            {!closed(item)&&<button className="primary" onClick={() => editClaim(item)}>
              <PenLine />
              Edit
            </button>}
            {!item.sfa&&<button
              className="secondary danger"
              onClick={async () => {
                if (!confirm("Delete activity and all attached documents?"))
                  return;
                try {
                  await save({ action: "delete", id });
                  I("");
                } catch (e) {
                  E((e as Error).message);
                }
              }}
            >
              <Trash2 />
              Delete
            </button>}
          </div>
        </Modal>
      )}
    </div>
  );
}
