import {requiresAdvisor} from "@/lib/review";
import { needsLevel } from "@/lib/research";
import { resolveEffectiveLevel } from "@/lib/event-context";
import { EventEvidence } from "./EventEvidence";
import { useState, useRef, useEffect } from "react";
import {
  Camera,
  Upload,
  ScanLine,
  PenLine,
  CheckCircle2,
  FileSearch,
} from "lucide-react";
import { rules, groups, byCode, conflict } from "@/lib/catalog";
import {
  categoryRemaining,
  counts,
  provisional,
  assessmentLabel,
  asiet,
  inputs,
  annual,
  calculateLedger,
  classifyActivity,
} from "@/lib/engine";
import {
  blank,
  eventModes,
  levelToReach,
  reachLabels,
  reachToLevel,
  registrationReaches,
  type Claim,
  type Entry,
  type EventMode,
  type RegistrationReach,
  type State,
} from "@/lib/model";
import type { NptelCourse } from "@/lib/nptel";
import { assess, fillFromScans } from "@/lib/assessment";
import { type ScanResult } from "@/lib/extraction";
import { fileBlob, upload, removeFile } from "@/lib/files";
import { request } from "@/lib/browser";
import { Modal, Field, Select, semesters } from "./UI";
import { Document } from "./Document";
import type { Save } from "./Tracker";
import type { Go } from "./Home";
export default function Scanner({
  autoSubmit=false,
  state,
  uid,
  save,
  go,
  ai,
  edit,
  filter,
  nptelCourse = null,
  onNptelSaved,
}: {
  autoSubmit?:boolean;
  state: State;
  uid: string;
  save: Save;
  go: Go;
  ai: boolean;
  edit?: Entry;
  filter: string;
  nptelCourse?: NptelCourse | null;
  onNptelSaved?: (courseId: string, entryId: string) => Promise<void>;
}) {
  const p = state.profile!;
  const [e, S] = useState<Claim>(() => {
    const event = state.events.find((x) => x.id === filter);
    return edit
      ? {
          ...edit,sfa:undefined,
          parentEvent: edit.parentEvent || edit.assessment?.parentEvent || "",
          issuing_college:
            edit.issuing_college || edit.assessment?.issuing_college || "",
          event_mode: edit.event_mode || edit.assessment?.event_mode || "",
          registration_reach:
            edit.registration_reach ||
            edit.assessment?.registration_reach ||
            levelToReach[edit.level] ||
            "",
        }
      : nptelCourse
        ? {
            ...blank(p.semester),
            code: "3.17",
            title: nptelCourse.title,
            parentEvent: "",
            organizer: nptelCourse.institute
              ? `NPTEL · ${nptelCourse.institute}`
              : "NPTEL",
            issuer: "NPTEL",
            date: nptelCourse.startDate || "",
            end: nptelCourse.endDate || "",
            notes: `NPTEL ${nptelCourse.code} (${nptelCourse.durationLabel || "Skilling course"})`,
            issuing_college: "",
            event_mode: "online",
            registration_reach: "",
            approval: "",
          }
        : {
            ...blank(p.semester),
            code: event?.code || filter,
            title: event?.title || "",
            parentEvent: "",
            organizer: event?.organizer || "",
            issuing_college: "",
            event_mode: "",
            registration_reach: "",
            approval: event?.list || "",
          };
  });
  const [open, O] = useState(!!edit || !!filter),
    [camera, C] = useState(false),
    [busy, B] = useState(""),
    [error, E] = useState(""),
    [ask, A] = useState(false),
    [scans, remember] = useState<ScanResult[]>([]),
    [selected, I] = useState(""),
    [summary, R] = useState("");
  const video = useRef<HTMLVideoElement>(null),
    picker = useRef<HTMLInputElement>(null);
  const set = (patch: Partial<Claim>) => S((prev) => ({ ...prev, ...patch }));
  const file = e.files.find((x) => x.id === selected) || e.files[0];
  const r = byCode[e.code];
  const unchanged =
    edit &&
    (
      Array.from(
        new Set([...Object.keys(edit), ...Object.keys(e)]),
      ) as (keyof Entry)[]
    ).every(
      (k) =>
        k === "notes" ||
        k === "semester" ||
        k === "assessment" || k === "sfa" ||
        (edit[k] ?? "") === (e[k] ?? ""),
    );
  const sameFiles =
    !!edit &&
    e.files.length === edit.files.length &&
    e.files.every((f, i) => f.id === edit.files[i]?.id);
  let candidate: Entry;
  if (unchanged && !scans.length) {
    candidate = { ...edit!, semester: e.semester, notes: e.notes };
  } else if (scans.length) {
    candidate = assess(e, scans, state.events, p);
  } else if (edit?.assessment && sameFiles) {
    const baseRule = byCode[e.code];
    const cls = edit.assessment.classification
      ? {
          ...edit.assessment.classification,
          reason:
            ["2.1", "2.2"].includes(e.code) && baseRule
              ? edit.approved
                ? `Rule ${e.code} (${baseRule.name}) KTU approval requirements satisfied (shared ${baseRule.cap}-point limit across ${baseRule.scope}).`
                : `Rule ${e.code} (${baseRule.name}) requires evidence that KTU organized or approved ${e.parentEvent || edit.assessment.parentEvent || e.title} (shared ${baseRule.cap}-point limit across ${baseRule.scope}).`
              : e.code && baseRule && e.code !== edit.code
                ? `Rule ${e.code} (${baseRule.name}): ${baseRule.evidence}`
                : edit.assessment.classification.reason,
        }
      : undefined;
    candidate = {
      ...e,
      assessment: {
        ...edit.assessment,
        parentEvent: e.parentEvent ?? edit.assessment.parentEvent,
        issuing_college: e.issuing_college ?? edit.assessment.issuing_college,
        event_mode: e.event_mode ?? edit.assessment.event_mode,
        registration_reach:
          e.registration_reach ?? edit.assessment.registration_reach,
        classification: cls,
      },
    };
  } else {
    candidate = assess(e, scans, state.events, p);
  }
  const before = categoryRemaining(
    p,
    state.entries.filter((x) => x.id !== e.id),
    e.code,
  );
  const row = calculateLedger(p, [
    candidate,
    ...state.entries.filter((x) => x.id !== e.id),
  ]).rows[0];
  useEffect(() => {
    if (!camera) return;
    let stream: MediaStream | undefined,
      active = true;
    navigator.mediaDevices
      ?.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      })
      .then((s) => {
        if (active && video.current) {
          video.current.srcObject = s;
          stream = s;
        } else s.getTracks().forEach((t) => t.stop());
      })
      .catch(() => {
        E("Camera permission unavailable. Upload an image instead.");
        C(false);
      });
    return () => {
      active = false;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [camera]);
  async function add(items: File[]) {
    if (!items.length || busy) return;
    E("");
    C(false);
    A(false);
    remember([]);
    R("");
    try {
      if (e.files.length + items.length > 6)
        throw Error("Attach up to six documents to each activity.");
      const hashes = new Set(
        [...state.entries, ...[e]].flatMap((x) => x.files.map((f) => f.hash)),
      );
      for (const [index, item] of items.entries()) {
        B("Checking document " + (index + 1) + " of " + items.length);
        const f = await upload(uid, item);
        if (hashes.has(f.hash)) {
          await removeFile(f.id);
          throw Error(
            "Duplicate Certificate. Open the original activity to add evidence.",
          );
        }
        hashes.add(f.hash);
        S((prev) => ({ ...prev, files: [...prev.files, f] }));
        I(f.id);
      }
      if (ai) A(true);
      else O(true);
    } catch (err) {
      E((err as Error).message);
    } finally {
      B("");
    }
  }
  function capture() {
    const v = video.current!,
      canvas = document.createElement("canvas");
    if (!v.videoWidth) return;
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext("2d")!.drawImage(v, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (blob) add([new File([blob], "Camera.jpg", { type: "image/jpeg" })]);
      },
      "image/jpeg",
      0.92,
    );
  }
  async function analyze(remote: boolean) {
    if (!file) return;
    E("");
    A(false);
    B(remote ? "Analyzing certificate with AI…" : "Reading on this device…");
    try {
      if (remote) {
        const docs: ScanResult[] = [];
        for (const [i, f] of e.files.entries()) {
          B(
            "Reading and checking public event details · document " +
              (i + 1) +
              " of " +
              e.files.length +
              " with PointUp AI…",
          );
          docs.push(
            await request<ScanResult>("scan", { id: f.id, consent: true }),
          );
        }
        const filled = fillFromScans(e, docs, state.events, p);
        const merged: Claim = edit
          ? {
              ...filled,
              title: e.title || filled.title,
              parentEvent: e.parentEvent || filled.parentEvent || "",
              organizer: e.organizer || filled.organizer,
              issuing_college:
                e.issuing_college || filled.issuing_college || "",
              event_mode: e.event_mode || filled.event_mode || "",
              registration_reach:
                e.registration_reach || filled.registration_reach || "",
              issuer: e.issuer || filled.issuer,
              holder: e.holder || filled.holder,
              code: filled.code || e.code,
            }
          : filled;
        remember(docs);
        S(merged);
        O(true);
        const checked = assess(merged, docs, state.events, p);
        const result = calculateLedger(p, [
          checked,
          ...state.entries.filter((x) => x.id !== e.id),
        ]).rows[0];
        R("AI assessment complete. " + checked.assessment?.referenceNote);
        if (counts(result.status)||(autoSubmit&&result.status===provisional&&result.provisional>0)) {
          B(requiresAdvisor(checked,result.status)?"Saving for SFA verification…":"Saving activity…");
          await save({ action: "save", claim: merged });
          if (nptelCourse) await onNptelSaved?.(nptelCourse.id, merged.id);
          go("Certificates", merged.id);
        } else if (result.status === provisional) {
          R(
            `Provisional estimate: ${result.provisional} pts. Review or correct any OCR errors, then save provisional points.`,
          );
        }
      } else {
        remember([]);
        const { recognize } = await import("@/lib/ocr");
        set({
          ...(await recognize(await fileBlob(uid, file.id), B)),
          proof: false,
          approved: false,
        });
        R(
          "On-device text extraction. Review the suggested fields and evidence text.",
        );
      }
      O(true);
    } catch (err) {
      const msg = (err as Error).message;
      if (msg.includes("AI service is temporarily busy") && e.files.length > 0) {
        const draftTitle =
          e.title.trim() ||
          e.files[0].name.replace(/\.[^.]+$/, "").slice(0, 120) ||
          "Uploaded certificate";
        const pendingClaim: Claim = {
          ...e,
          title: draftTitle,
          proof: false,
          approved: false,
          uncertain: true,
          notes:
            e.notes ||
            "Saved pending AI analysis. Will resume when capacity is available.",
        };
        try {
          await save({ action: "save", claim: pendingClaim });
          S(pendingClaim);
        } catch {
          // Keep uploaded files in form state if draft save cannot run now.
        }
        R(msg);
      } else {
        E(msg + " Try on-device OCR or manual entry.");
      }
      O(true);
    } finally {
      A(false);
      B("");
    }
  }
  async function recheckWithCorrections() {
    if (!e.files.length || busy) return;
    E("");
    B("Re-checking corrected details and public event evidence…");
    try {
      const docs: ScanResult[] = [
        await request<ScanResult>("classify", {
          id: e.files[0].id,
          consent: true,
          corrections: {
            title: e.title,
            parentEvent: e.parentEvent || "",
            organizer: e.organizer,
            issuer: e.issuer || "",
            holder: e.holder,
            code: e.code,
          },
        }),
      ];
      for (const f of e.files.slice(1)) {
        docs.push(
          await request<ScanResult>("scan", { id: f.id, consent: true }),
        );
      }
      const filled = fillFromScans(e, docs, state.events, p);
      const merged: Claim = {
        ...filled,
        title: e.title || filled.title,
        parentEvent: e.parentEvent || filled.parentEvent || "",
        organizer: e.organizer || filled.organizer,
        issuing_college: e.issuing_college || filled.issuing_college || "",
        event_mode: e.event_mode || filled.event_mode || "",
        registration_reach:
          e.registration_reach || filled.registration_reach || "",
        issuer: e.issuer || filled.issuer,
        holder: e.holder || filled.holder,
        code: filled.code || e.code,
      };
      if (merged.code !== filled.code && needsLevel(merged.code)) {
        merged.level =
          docs[0]?.research?.level ||
          docs[0]?.classification?.reported ||
          merged.level;
        merged.registration_reach =
          (merged.level && levelToReach[merged.level]) ||
          merged.registration_reach;
      }
      remember(docs);
      S(merged);
      const checked = assess(merged, docs, state.events, p);
      const result = calculateLedger(p, [
        checked,
        ...state.entries.filter((x) => x.id !== e.id),
      ]).rows[0];
      if (counts(result.status)||(autoSubmit&&result.status===provisional&&result.provisional>0)) {
        B(requiresAdvisor(checked,result.status)?"Saving for SFA verification…":"Saving activity…");
        await save({ action: "save", claim: checked });
        go("Certificates", checked.id);
      } else if (result.status === provisional) {
        R(
          `Re-checked: ${result.provisional} provisional pts. Save provisional points to update your dashboard.`,
        );
      } else {
        R(
          "Re-checked with updated details. " +
            checked.assessment?.referenceNote,
        );
      }
    } catch (err) {
      E((err as Error).message);
    } finally {
      B("");
    }
  }
  const field = (k: keyof Claim, label: string, type = "text") => (
    <Field
      label={label}
      type={type}
      required={k === "title"}
      value={String(e[k] ?? "")}
      onChange={(value) => set({ [k]: value })}
    />
  );
  function changeRule(code: string) {
    const keepLevel = needsLevel(code)
      ? scans[0]?.research?.level ||
        scans[0]?.classification?.reported ||
        edit?.assessment?.research?.level ||
        edit?.assessment?.classification?.reported ||
        e.level ||
        resolveEffectiveLevel(
          {
            organizer: e.organizer,
            issuer: e.issuer,
            issuing_college: e.issuing_college,
            event_mode: e.event_mode,
            parentEvent: e.parentEvent,
            scopeProof: e.notes,
            evidence: e.notes,
            title: e.title,
          },
          code,
          scans[0]?.research || edit?.assessment?.research,
          true,
          p.college,
        )
      : "";
    set({
      code,
      result: "",
      rank: "",
      approved: false,
      proof: false,
      level: keepLevel,
      registration_reach: (keepLevel && levelToReach[keepLevel]) || "",
      score: undefined,
    });
  }
  async function submit() {
    B("Saving activity…");
    E("");
    try {
      await save({ action: "save", claim: candidate });
      if (nptelCourse) await onNptelSaved?.(nptelCourse.id, e.id);
      go("Certificates", e.id);
    } catch (err) {
      E((err as Error).message);
    } finally {
      B("");
    }
  }
  return (
    <div className={"stack " + (open ? "" : "scan-single")}>
      <section className="glass pane stack">
        <div className="between">
          <h2>{edit ? "Supporting evidence" : "Add a certificate"}</h2>
          <span className="muted">{e.files.length} / 6</span>
        </div>
        <p className="hint">
          Upload one activity at a time. Attach supporting documents together.
          Eligible AI checks save automatically to your personal tracker.
          Official KTU verification is separate.
        </p>
        <input
          hidden
          type="file"
          multiple
          ref={picker}
          accept="image/png,image/jpeg,application/pdf"
          onChange={(evt) => {
            add(Array.from(evt.target.files || []));
            evt.target.value = "";
          }}
        />
        {camera ? (
          <div className="camera">
            <video ref={video} autoPlay muted playsInline />
            <div className="frame" />
            <div className="actions">
              <button className="primary" onClick={capture}>
                Capture
              </button>
              <button className="secondary" onClick={() => C(false)}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div
            className="drop"
            onDragOver={(evt) => evt.preventDefault()}
            onDrop={(evt) => {
              evt.preventDefault();
              add(Array.from(evt.dataTransfer.files));
            }}
          >
            {!e.files.length && !open && (
              <>
                <ScanLine size={58} />
                <h3>Scan or drop your certificate here</h3>
              </>
            )}
            <div className="actions">
              <button
                className="primary"
                disabled={!!busy}
                onClick={() =>
                  navigator.mediaDevices
                    ? C(true)
                    : E("Camera needs HTTPS or localhost.")
                }
              >
                <Camera />
                Use camera
              </button>
              <button
                className="secondary"
                disabled={!!busy}
                onClick={() => picker.current?.click()}
              >
                <Upload />
                Upload files
              </button>
            </div>
            <p className="hint">
              JPEG, PNG or PDF · 6 MB each · Up to 12 pages
            </p>
          </div>
        )}
        {e.files.map((f) => (
          <Document
            key={f.id}
            uid={uid}
            file={f}
            remove={async () => {
              try {
                if (!edit?.files.some((x) => x.id === f.id))
                  await removeFile(f.id);
                remember([]);
                R("");
                set({ files: e.files.filter((x) => x.id !== f.id) });
                A(false);
              } catch {
                E("Could not remove the file.");
              }
            }}
          />
        ))}
        {file && (
          <>
            {e.files.length < 6 && (
              <div className="stack">
                <button
                  type="button"
                  className="secondary"
                  disabled={!!busy}
                  onClick={() => picker.current?.click()}
                >
                  <Upload /> Add supporting evidence
                </button>
                <p className="hint">
                  Optional · Keep the certificate first. Attach a poster,
                  brochure, registration screenshot or announcement for the same
                  event and edition, then run the check.
                </p>
              </div>
            )}
            {e.files.length > 1 && (
              <Select
                label="Document for on-device OCR"
                options={e.files.map((f) => [f.id, f.name] as [string, string])}
                value={file.id}
                onChange={(id) => {
                  I(id);
                  A(false);
                }}
              />
            )}
            {ask && (
              <Modal title="Check this activity?" close={() => A(false)}>
                <p>
                  Send the text or images of all {e.files.length} attached
                  documents, including personal information, to PointUp AI for one
                  assessment?
                </p>
                <p>
                  PointUp AI searches official announcements and publicly indexed
                  LinkedIn posts using public event details only. PointUp reuses
                  sources and college locations for this edition without storing
                  participant names. Eligible activities save automatically. AI
                  checks cannot establish authenticity or official KTU approval.
                </p>
                <button className="primary" onClick={() => analyze(true)}>
                  Analyze with AI
                </button>
                <button
                  className="secondary"
                  onClick={() => {
                    A(false);
                    O(true);
                  }}
                >
                  Continue without AI
                </button>
              </Modal>
            )}
            <div className="actions">
              {ai && (
                <button
                  className="primary"
                  disabled={!!busy}
                  onClick={() => A(true)}
                >
                  <ScanLine />
                  Check &amp; save eligible activity
                </button>
              )}
              <button
                className="secondary"
                disabled={!!busy}
                onClick={() => analyze(false)}
              >
                <FileSearch />
                Read on device
              </button>
            </div>
          </>
        )}
        {!ai && (
          <p className="hint">
            PointUp AI is currently unavailable. Upload a document for on-device OCR or enter
            the details yourself.
          </p>
        )}
        {!open && (
          <button
            className="link self-center"
            disabled={!!busy}
            onClick={() => O(true)}
          >
            <PenLine />
            Enter manually
          </button>
        )}
        {edit?.sfa&&<p className="notice">{edit.sfa.status} · {edit.sfa.reason||edit.sfa.requirement} Keep the original files and recheck after adding evidence.</p>}
        {busy && (
          <div role="status" className="notice scanning">
            {busy}
          </div>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
      </section>
      {open && (
        <form
          className="split"
          onSubmit={(ev) => {
            ev.preventDefault();
            submit();
          }}
        >
          <section className="glass pane stack">
            <h2>Activity details</h2>
            {summary && <p className="notice">{summary}</p>}
            <Field
              label="Activity name"
              value={e.title}
              onChange={(title) => set({ title })}
              required
              onBlur={() => {
                if (!e.code) changeRule(classifyActivity(e.title));
              }}
            />
            <Select
              label="KTU activity category"
              value={e.code}
              options={rules.map(
                (x) => [x.code, x.code + " · " + x.name] as [string, string],
              )}
              empty="Unclassified"
              onChange={changeRule}
            />
            <div className="form-grid">
              {(needsLevel(e.code) ||
                !!e.parentEvent ||
                !!candidate.assessment?.parentEvent) &&
                field("parentEvent", "Parent festival / umbrella event")}
              {field("organizer", "Organizer / issuer")}
              {field("issuing_college", "Issuing college")}
              {field("issuer", "Certificate issuer")}
              <Select
                label="Event mode"
                value={e.event_mode || ""}
                options={eventModes.map(
                  (m) =>
                    [m, m[0].toUpperCase() + m.slice(1)] as [string, string],
                )}
                empty="Unspecified"
                onChange={(v) => set({ event_mode: v as EventMode | "" })}
              />
              {field("holder", "Certificate holder")}
              {field("date", "Activity / start date", "date")}
              {field("end", "End date", "date")}
              {field("issued", "Certificate issue date", "date")}
              <Select
                label="Semester"
                value={e.semester}
                options={semesters(p.programme)}
                onChange={(v) => set({ semester: +v })}
              />
              {needsLevel(e.code) && r && (() => {
                const effectiveUiLevel =
                  e.level ||
                  (e.registration_reach
                    ? reachToLevel[e.registration_reach]
                    : "") ||
                  candidate.level ||
                  resolveEffectiveLevel(
                    {
                      organizer: e.organizer,
                      issuer: e.issuer,
                      issuing_college: e.issuing_college,
                      event_mode: e.event_mode,
                      parentEvent: e.parentEvent,
                      scopeProof: e.notes,
                      evidence: e.notes,
                      title: e.title,
                    },
                    e.code,
                    candidate.assessment?.research,
                    true,
                    p.college,
                  );
                const effectiveReach =
                  e.registration_reach ||
                  (effectiveUiLevel && levelToReach[effectiveUiLevel]) ||
                  "own_college";
                return (
                  <>
                    <Select
                      label="Registration reach"
                      value={effectiveReach}
                      options={registrationReaches.map(
                        (k) => [k, reachLabels[k]] as [string, string],
                      )}
                      onChange={(reach) =>
                        set({
                          registration_reach: reach as RegistrationReach,
                          level: reachToLevel[reach as RegistrationReach],
                        })
                      }
                    />
                    <Select
                      label="Event level"
                      value={effectiveUiLevel}
                      options={Object.keys(r.options)}
                      onChange={(level) =>
                        set({
                          level,
                          registration_reach: levelToReach[level] || "",
                        })
                      }
                    />
                    <Field
                      label="Certificate-stated level"
                      value={
                        candidate.assessment?.classification?.reported ||
                        "Not stated on certificate"
                      }
                      readOnly
                      onChange={() => {}}
                    />
                  </>
                );
              })()}
              {e.outcome && (
                <Field
                  label="Participation / achievement"
                  value={e.outcome}
                  readOnly
                  onChange={() => {}}
                />
              )}
              {["1.2", "1.3", "1.13", "2.2", "2.4"].includes(e.code) && (
                <Select
                  label="Prize"
                  value={e.rank}
                  options={["First", "Second", "Third"]}
                  empty="Choose rank"
                  onChange={(rank) => set({ rank })}
                />
              )}
              {r && ["choice", "test"].includes(r.kind) && (
                <Select
                  label="Result / track"
                  value={e.result}
                  options={Object.keys(r.options)}
                  empty="Select result"
                  onChange={(result) => set({ result })}
                />
              )}
              {Object.entries(inputs(e)).map(([k, label]) => (
                <Field
                  key={k}
                  label={label}
                  type="number"
                  min={0}
                  step="any"
                  value={String(e[k as keyof Claim] ?? "")}
                  onChange={(v) =>
                    set({ [k]: v === "" ? undefined : Number(v) })
                  }
                />
              ))}
              {(annual(e) || e.code === "1.4") &&
                field("year", "Academic year starting (YYYY)")}
              {e.code === "3.17" &&
                field("approval", "KTU list version / reference")}
              {field("serial", "Certificate ID")}
              {(["1.4", "3.5", "3.6", "3.7", "3.10"].includes(e.code) ||
                e.identity) &&
                field("identity", "Shared event / project ID")}
              {field("location", "Location")}
              {e.qr && field("qr", "QR or verification reference")}
            </div>
            <p className="hint">
              Correct OCR spelling errors in the name, organizer or event title
              if needed. Attach supporting evidence to establish missing
              approvals or dates.
            </p>
            {ai &&
              e.files.length > 0 &&
              (scans.length > 0 || (!!edit?.assessment && sameFiles)) && (
                <button
                  type="button"
                  className="secondary self-start"
                  disabled={!!busy}
                  onClick={recheckWithCorrections}
                >
                  <ScanLine />
                  Re-check event &amp; rules
                </button>
              )}
            <label>
              Evidence and notes
              <textarea
                aria-label="Evidence and notes"
                value={e.notes}
                maxLength={2500}
                onChange={(ev) => set({ notes: ev.target.value })}
              />
            </label>
          </section>
          <section className="glass pane stack sticky-card">
            <h2>Certificate assessment</h2>
            {needsLevel(e.code) && (
              <EventEvidence
                assessment={candidate.assessment}
                potential={row.potential}
                provisional={row.provisional}
                range={row.range}
                code={e.code}
                entry={candidate}
                profileCollege={p.college}
                effectiveLevel={
                  e.level ||
                  (e.registration_reach
                    ? reachToLevel[e.registration_reach]
                    : "") ||
                  candidate.level
                }
              />
            )}
            {r && (
              <>
                <h3>
                  Group {groups[r.group - 1]} · Rule {r.code}
                </h3>
                <p className="hint">
                  Handbook p. {r.page} · PDF p. {r.pdf}
                </p>
                <p>{r.evidence}</p>
                {asiet(p) && e.code === "3.1" && (
                  <p className="notice">{conflict}</p>
                )}
              </>
            )}
            <div className="notice stack">
              <h2>
                {row.points > 0
                  ? `${row.points} pts · ${assessmentLabel(row.status)}`
                  : row.provisional > 0
                    ? `Estimated Points: ${row.provisional} pts · Pending SFA Verification`
                    : row.range
                      ? `Possible ${row.range.join("–")} pts · ${assessmentLabel(row.status)}`
                      : `0 pts · ${assessmentLabel(row.status)}`}
              </h2>
              <p>
                Handbook value {row.raw} pts ·{" "}
                {row.provisional > 0 && row.points === 0
                  ? `Estimated Points ${row.provisional} pts · Pending SFA Verification`
                  : `Eligible ${row.points} pts`}
              </p>
              <p>
                Category remaining before saving · {before ?? "Unconfirmed"}
              </p>
              <p>
                Category remaining after saving ·{" "}
                {row.remaining ?? "Unconfirmed"}
                {row.provisional > 0 && row.estimatedRemaining !== null
                  ? ` (est. ${row.estimatedRemaining} after provisional)`
                  : ""}
              </p>
              <p>{row.reason}</p>
            </div>
            {edit && (
              <p className="hint">
                Changes are checked against the saved evidence.
              </p>
            )}
            {error && <p className="error">{error}</p>}
            <button disabled={!!busy} className="primary">
              <CheckCircle2 />
              {edit
                ? "Save changes"
                : row.provisional > 0 && row.points === 0
                  ? "Save provisional points"
                  : "Save activity"}
            </button>
          </section>
        </form>
      )}
    </div>
  );
}
