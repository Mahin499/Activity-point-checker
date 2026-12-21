import { byCode } from "@/lib/catalog";
import { externalOnlineStatus, organizerScopeLevel } from "@/lib/event-context";
import { reachToLevel, type Assessment, type Entry } from "@/lib/model";

export function EventEvidence({
  assessment,
  potential,
  provisional = 0,
  range,
  code = "",
  entry,
  profileCollege = "",
  effectiveLevel = "",
}: {
  assessment?: Assessment;
  potential: number;
  provisional?: number;
  range?: number[];
  code?: string;
  entry?: Entry;
  profileCollege?: string;
  effectiveLevel?: string;
}) {
  const research = assessment?.research,
    info = assessment?.classification,
    rule = code ? byCode[code] : undefined;
  const scopeInfo = externalOnlineStatus(
    {
      issuing_college: entry?.issuing_college || assessment?.issuing_college,
      event_mode: entry?.event_mode || assessment?.event_mode,
      organizer: entry?.organizer,
      issuer: entry?.issuer,
      location: entry?.location,
      evidence: entry?.notes,
      scopeProof: entry?.notes,
      title: entry?.title,
      parentEvent: entry?.parentEvent,
    },
    profileCollege,
  );
  const orgScope = organizerScopeLevel({
    organizer: entry?.organizer,
    issuer: entry?.issuer,
    parentEvent: entry?.parentEvent,
    scopeProof: entry?.notes,
    evidence: entry?.notes,
  });
  const isExternalOnline =
    ["2.3", "2.4"].includes(code) &&
    scopeInfo.isExternalOnline &&
    orgScope !== "State";
  const activeLevel =
    effectiveLevel ||
    entry?.level ||
    (entry?.registration_reach ? reachToLevel[entry.registration_reach] : "") ||
    "";
  const mismatchedReason =
    !!info?.reason &&
    !!code &&
    code !== "3.15" &&
    /\b3\.15\b/.test(info.reason);
  const reasonText =
    mismatchedReason && rule
      ? `Rule ${code} (${rule.name}): ${rule.evidence}${rule.cap ? ` (shared ${rule.cap}-point limit across ${rule.scope})` : ""}.`
      : info?.reason ||
        (rule ? `Rule ${code} (${rule.name}): ${rule.evidence}` : "");
  const verifiedLevel =
    assessment?.levelConfirmed && research?.level ? research.level : "";
  const unconfirmedCustom =
    !verifiedLevel &&
    info?.reported !== activeLevel &&
    info?.supportingLevel !== activeLevel;
  const evidenceRecommended =
    isExternalOnline &&
    unconfirmedCustom &&
    research?.status !== "inferred" &&
    ["State", "National"].includes(activeLevel);
  return (
    <section className="notice stack event-evidence">
      {assessment?.parentEvent && (
        <p>Parent event · {assessment.parentEvent}</p>
      )}
      {(scopeInfo.issuingCollege || scopeInfo.eventMode) && (
        <p>
          Detected issuer &amp; mode ·{" "}
          {[scopeInfo.issuingCollege, scopeInfo.eventMode]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
      {info?.reported && (
        <p>
          Certificate-stated level · <b>{info.reported}</b>{" "}
          {!verifiedLevel && "(not independently verified)"}
        </p>
      )}
      {info?.supportingLevel && (
        <p>Supporting document · {info.supportingLevel}</p>
      )}
      {info?.advertised && (
        <p>Advertised points are subject to the handbook rules.</p>
      )}
      {range && (
        <p>
          Possible points after limits ·{" "}
          {range[0] === range[1] ? range[0] : range.join("–")}
        </p>
      )}
      {provisional > 0 ? (
        <strong>
          Provisional estimate · {provisional} pts. Official KTU verification is
          separate.
        </strong>
      ) : (
        potential > 0 && (
          <strong>
            Conditional estimate · {potential} pts after category limits. Not
            counted yet.
          </strong>
        )
      )}
      {reasonText && <p>{reasonText}</p>}
      <h3>
        {verifiedLevel
          ? verifiedLevel + " level · independently verified"
          : research?.status === "inferred" && research.level
            ? research.level + " level · inferred from participation"
            : isExternalOnline
              ? "External college · Online (open registration)"
              : info?.reported
                ? "No independent confirmation"
                : "Event level not confirmed"}
      </h3>
      <p>
        {isExternalOnline && unconfirmedCustom && research?.status !== "inferred"
          ? activeLevel === "Zonal"
            ? "Possible State (10 pts) / National (15 pts) — attach the event poster or brochure confirming All-Kerala or National scope for SFA verification."
            : evidenceRecommended
              ? "Evidence recommended: attach event announcement/poster"
              : research?.reason ||
                "Attach an official event announcement or brochure and run the AI check."
          : research?.reason ||
            "Attach an official event announcement or brochure and run the AI check."}
      </p>
      {info?.subject && research?.searched && (
        <p className="hint">Research subject · {info.subject}</p>
      )}
      {research?.confidence && (
        <p className="hint">
          Scope confidence · {research.confidence}. This does not establish
          certificate authenticity.
        </p>
      )}
      {!!research?.distribution?.colleges.length && (
        <p>
          Public participation · {research.distribution.colleges.length}{" "}
          colleges · {research.distribution.districts.length} districts ·{" "}
          {research.distribution.states.length} states ·{" "}
          {research.distribution.countries.length} countries
        </p>
      )}
      {research?.sources.map((source) => (
        <div key={source.url} className="stack">
          <a
            className="link"
            href={source.url}
            target="_blank"
            rel="noopener noreferrer"
            referrerPolicy="no-referrer"
          >
            {source.title} ↗
          </a>
          <p className="hint">{source.evidence}</p>
          {source.ktuNotice && <p>{source.ktuNotice}</p>}
        </div>
      ))}
      {info?.predictions.length ? (
        <details>
          <summary>Model suggestions</summary>
          <p className="hint">
            These scores rank possible categories. Eligibility depends on the
            rule and evidence.
          </p>
          {info.predictions.slice(0, 3).map((p) => (
            <p key={p.code}>
              Rule {p.code} · {(p.probability * 100).toFixed(1)}%
            </p>
          ))}
        </details>
      ) : null}
      {research?.searched && (
        <p className="hint">
          Public event research ·{" "}
          {new Date(research.checkedAt).toLocaleDateString("en-IN")}
        </p>
      )}
    </section>
  );
}
