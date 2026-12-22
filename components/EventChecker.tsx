"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  ExternalLink,
  FileText,
  ImagePlus,
  Loader2,
  Moon,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  XCircle,
} from "lucide-react";
import type { EventAssessmentResult } from "@/lib/event-checker";
import { EventExpiry,Registration,useEventClock } from "./EventTiming";
import {deadlineLabel,listingExpiry} from "@/lib/event-dates";
import { Logo } from "./UI";

const ACCEPTED_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
];

export default function EventChecker() {
  const [dark, setDark] = useState(false);
  const [whatsappText, setWhatsappText] = useState("");
  const [posterFile, setPosterFile] = useState<File | null>(null);
  const [posterPreviewUrl, setPosterPreviewUrl] = useState("");
  const [dragging, setDragging] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [analyzing, setAnalyzing] = useState(false);
  const [stageText, setStageText] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<EventAssessmentResult | null>(null);
  const [allowPoster,setAllowPoster] = useState(false);
  const now = useEventClock();
  const cutoff = result ? listingExpiry(result.eventDate,result.registrationDeadline) : NaN;
  const [honeypot, setHoneypot] = useState("");

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDark(
      localStorage.getItem("appearance") === "dark" ||
        (!localStorage.getItem("appearance") &&
          matchMedia("(prefers-color-scheme:dark)").matches),
    );
  }, []);

  useEffect(() => {
    return () => {
      if (posterPreviewUrl) URL.revokeObjectURL(posterPreviewUrl);
    };
  }, [posterPreviewUrl]);

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    localStorage.setItem("appearance", next ? "dark" : "light");
  };

  function selectFile(file: File | undefined | null) {
    if (!file) return;
    setError("");
    if (file.size > 6 * 1024 * 1024) {
      setError("Upload an image or PDF smaller than 6 MB.");
      return;
    }
    const lower = file.name.toLowerCase();
    const okType =
      ACCEPTED_TYPES.includes(file.type) ||
      /\.(jpe?g|png|webp|pdf)$/.test(lower);
    if (!okType) {
      setError("Only JPG, PNG, WebP images and PDF banners are supported.");
      return;
    }
    if (posterPreviewUrl) URL.revokeObjectURL(posterPreviewUrl);
    setAllowPoster(false);
    setPosterFile(file);
    if (file.type !== "application/pdf" && !lower.endsWith(".pdf")) {
      setPosterPreviewUrl(URL.createObjectURL(file));
    } else {
      setPosterPreviewUrl("");
    }
  }

  function clearAll() {
    setWhatsappText("");
    if (posterPreviewUrl) URL.revokeObjectURL(posterPreviewUrl);
    setPosterFile(null);
    setPosterPreviewUrl("");
    setUploadProgress(0);
    setError("");
    setResult(null);
    setStageText("");
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (cameraInputRef.current) cameraInputRef.current.value = "";
  }

  async function handleAnalyze(e: React.FormEvent) {
    e.preventDefault();
    if (analyzing) return;
    if (!whatsappText.trim() && !posterFile) {
      setError("Paste a WhatsApp announcement or upload an event poster first.");
      return;
    }
    setError("");
    setResult(null);
    setAnalyzing(true);
    setUploadProgress(posterFile ? 5 : 100);
    setStageText(
      posterFile
        ? "Uploading poster and preparing analysis…"
        : "Analyzing event details with PointUp AI…",
    );

    try {
      const formData = new FormData();
      formData.append("whatsappText", whatsappText);
      formData.append("website", honeypot);
      if (posterFile && allowPoster) formData.append("allowPoster","yes");
      if (posterFile) formData.append("poster", posterFile);

      const data = await new Promise<EventAssessmentResult>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", "/api/event-checker");
        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable) {
            const pct = Math.min(100, Math.round((ev.loaded / ev.total) * 100));
            setUploadProgress(pct);
            if (pct >= 100) {
              setStageText(
                "Cross-checking details, searching official public sources, and computing KTU 2024 rules…",
              );
            }
          }
        };
        xhr.onload = () => {
          try {
            const json = JSON.parse(xhr.responseText || "{}") as
              | EventAssessmentResult
              | { error?: string };
            if (xhr.status >= 200 && xhr.status < 300 && "status" in json) {
              resolve(json);
            } else {
              reject(
                new Error(
                  ("error" in json && json.error) ||
                    "AI analysis failed. Please try again.",
                ),
              );
            }
          } catch {
            reject(new Error("AI analysis failed. Please try again."));
          }
        };
        xhr.onerror = () =>
          reject(new Error("Network error while contacting Event Checker."));
        xhr.send(formData);
      });

      setUploadProgress(100);
      setResult(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Event analysis is temporarily unavailable. Please try again later.",
      );
    } finally {
      setAnalyzing(false);
      setStageText("");
    }
  }

  const statusTone =
    result?.status === "GREEN"
      ? "ev-status-green"
      : result?.status === "AMBER"
        ? "ev-status-amber"
        : "ev-status-red";

  return (
    <main className="center checker-layout" data-dark={dark}>
      <div className="checker-shell stack">
        <header className="checker-topbar glass pane">
          <Logo />
          <div className="actions" style={{ gap: 10 }}>
            <button
              type="button"
              className="circle glass"
              aria-label="Toggle appearance"
              onClick={toggleTheme}
            >
              {dark ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <Link href="/login" className="secondary checker-back">
              <ArrowLeft size={16} />
              Back to Sign In
            </Link>
          </div>
        </header>

        <section className="glass pane stack">
          <div className="stack" style={{ gap: 6 }}>
            <span className="explainer-pill">
              <Sparkles size={13} style={{ marginRight: 5 }} />
              PointUp AI · KTU 2024 Scheme
            </span>
            <h1 style={{ margin: 0, fontSize: "clamp(24px, 3vw, 32px)" }}>
              Event Point Checker
            </h1>
            <p className="hint">
              Paste a WhatsApp event announcement, upload a poster/PDF banner,
              or combine both to check KTU 2024 activity point eligibility
              without signing in.
            </p>
          </div>

          <form className="stack" onSubmit={handleAnalyze}>
            {/* Honeypot spam trap */}
            <input
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
              style={{
                position: "absolute",
                left: "-9999px",
                width: 1,
                height: 1,
                opacity: 0,
              }}
            />

            <div className="checker-inputs">
              <label className="stack">
                <span>A. WhatsApp announcement or event message</span>
                <textarea
                  className="checker-textarea"
                  placeholder="Paste WhatsApp forward, workshop invite, hackathon schedule, webinar notice, fee, dates and registration link…"
                  value={whatsappText}
                  maxLength={12000}
                  onChange={(e) => setWhatsappText(e.target.value)}
                  disabled={analyzing}
                />
              </label>

              <div className="stack">
                <span className="checker-label">
                  B. Event poster or banner (JPG, PNG, WebP, PDF)
                </span>
                <div
                  className={`checker-dropzone${dragging ? " dragging" : ""}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragging(false);
                    selectFile(e.dataTransfer.files?.[0]);
                  }}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    aria-label="Upload event poster or PDF"
                    style={{ display: "none" }}
                    onChange={(e) => selectFile(e.target.files?.[0])}
                  />
                  <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    aria-label="Capture poster with camera"
                    style={{ display: "none" }}
                    onChange={(e) => selectFile(e.target.files?.[0])}
                  />

                  {posterFile ? (
                    <div className="checker-preview stack">
                      {posterPreviewUrl ? (
                        <img
                          src={posterPreviewUrl}
                          alt="Uploaded poster preview"
                          className="checker-thumb"
                        />
                      ) : (
                        <div className="checker-pdf-chip">
                          <FileText size={24} />
                          <span>{posterFile.name}</span>
                        </div>
                      )}
                      <p className="hint" style={{ margin: 0 }}>
                        {posterFile.name} ·{" "}
                        {(posterFile.size / 1024 / 1024).toFixed(2)} MB
                      </p>
                      <div className="actions" style={{ justifyContent: "center" }}>
                        <button
                          type="button"
                          className="secondary"
                          onClick={() => fileInputRef.current?.click()}
                          disabled={analyzing}
                        >
                          <Upload size={15} />
                          Replace file
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="checker-empty stack">
                      <ImagePlus size={30} className="blue" />
                      <p style={{ margin: 0, fontWeight: 600 }}>
                        Drag &amp; drop poster or choose file
                      </p>
                      <p className="hint" style={{ margin: 0 }}>
                        Supports JPG, PNG, WebP images and PDFs up to 6 MB
                      </p>
                      <div className="actions" style={{ justifyContent: "center" }}>
                        <button
                          type="button"
                          className="secondary"
                          onClick={() => fileInputRef.current?.click()}
                          disabled={analyzing}
                        >
                          <Upload size={15} />
                          Gallery / Files
                        </button>
                        <button
                          type="button"
                          className="secondary"
                          onClick={() => cameraInputRef.current?.click()}
                          disabled={analyzing}
                        >
                          <Camera size={15} />
                          Camera
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <p className="hint">Qualifying upcoming events are shared in Explore. Only upload public announcements.</p>
            {posterFile && <label className="hint"><input type="checkbox" checked={allowPoster} onChange={event=>setAllowPoster(event.target.checked)} /> I have permission to display a preview of this poster in Explore.</label>}
            {analyzing && (
              <div className="notice stack" role="status" aria-live="polite">
                <div className="between">
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 600 }}>
                    <Loader2 size={16} className="spin" />
                    {stageText || "Analyzing event with PointUp AI…"}
                  </span>
                  <span>{uploadProgress}%</span>
                </div>
                <div className="bar">
                  <div style={{ width: `${uploadProgress}%` }} />
                </div>
              </div>
            )}

            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}

            <div className="actions">
              <button
                type="submit"
                className="primary"
                disabled={analyzing || (!whatsappText.trim() && !posterFile)}
              >
                <Sparkles size={16} />
                {analyzing ? "Analyzing…" : "Analyze with AI"}
              </button>
              <button
                type="button"
                className="secondary"
                onClick={clearAll}
                disabled={analyzing}
              >
                <Trash2 size={16} />
                Clear
              </button>
            </div>
          </form>
        </section>

        {result && (
          <section
            className="glass pane stack checker-result"
            aria-label="Event assessment result"
          >
            <div className="between flex-wrap" style={{ gap: 12 }}>
              <div className={`ev-status-pill ${statusTone}`}>
                {result.status === "GREEN" ? (
                  <CheckCircle2 size={18} />
                ) : result.status === "AMBER" ? (
                  <AlertTriangle size={18} />
                ) : (
                  <XCircle size={18} />
                )}
                <span>
                  {result.status}: {result.statusLabel}
                </span>
              </div>
              <div className="actions" style={{ gap: 8 }}>
                {result.cached && (
                  <span className="badge">Cached assessment</span>
                )}
                {result.publishedToExplore && now < cutoff && (
                  <span className="badge verified">
                    Published to Explore
                  </span>
                )}
                <span className="badge">
                  AI confidence {Math.round(result.confidence * 100)}%
                </span>
              </div>
            </div>

            <div className="between flex-wrap" style={{ gap: 12 }}>
              <div>
                <h2 style={{ margin: 0 }}>{result.eventName}</h2>
                <p className="hint" style={{ marginTop: 4 }}>
                  {result.organizer}
                  {result.hostingInstitution &&
                  result.hostingInstitution !== result.organizer
                    ? ` · Hosted by ${result.hostingInstitution}`
                    : ""}
                  {result.professionalSociety
                    ? ` · ${result.professionalSociety}`
                    : ""}
                </p>
              </div>
              <div className="ev-points-box">
                <small>Potential Participation Points</small>
                <strong>{result.potentialParticipationPoints} pts</strong>
                {result.potentialAchievementPoints !== null && (
                  <span>
                    Up to {result.potentialAchievementPoints} achievement pts
                  </span>
                )}
              </div>
            </div>

            <p className="notice" style={{ margin: 0 }}>
              <b>Important:</b> Potential points shown here are KTU 2024
              handbook estimates — they are <b>not earned points</b>. Official
              points require completing the activity, submitting your
              certificate inside PointUp KTU, and Faculty Advisor (SFA)
              verification.
            </p>

            <div className="checker-grid">
              <div>
                <small>Activity Category</small>
                <p>
                  {result.activityGroup} · {result.eventType}
                </p>
              </div>
              <div>
                <small>KTU Handbook Reference</small>
                <p>{result.handbookReference}</p>
              </div>
              <div>
                <small>Event Level &amp; Scope</small>
                <p>
                  {result.eventLevel || "Not confirmed"} ({result.participationScope})
                </p>
              </div>
              <div>
                <small>Category Limit</small>
                <p>
                  {result.categoryLimit !== null
                    ? `${result.categoryLimit} pts cap`
                    : "Unconfirmed"}
                </p>
              </div>
              <div>
                <small>Date &amp; Mode</small>
                <p>
                  {result.eventDate || "Date unspecified"}
                  {result.eventTime ? ` (${result.eventTime})` : ""} ·{" "}
                  {result.eventMode || "Mode unspecified"}
                  {result.location ? ` · ${result.location}` : ""}
                </p>
              </div>
              <div>
                <small>Registration Deadline &amp; Fee</small>
                <p>
                  {result.registrationDeadline ? deadlineLabel(result.registrationDeadline) : "Deadline unspecified"} ·{" "}
                  {result.registrationFee || "Fee not listed"}
                </p>
              </div>
              <div>
                <small>Duration Requirement</small>
                <p>{result.durationRequirement}</p>
              </div>
              <div>
                <small>Organizer Eligibility</small>
                <p>{result.organizerEligibility}</p>
              </div>
            </div>

            <div className="stack" style={{ gap: 6 }}>
              <h3 style={{ margin: 0 }}>AI Assessment Explanation</h3>
              <p style={{ margin: 0 }}>{result.explanation}</p>
              <p className="hint" style={{ margin: 0 }}>
                <b>Required Certificate / Evidence:</b> {result.requiredEvidence}
              </p>
              <p className="hint" style={{ margin: 0 }}>
                <b>SFA Verification:</b> {result.sfaVerificationRequirement}
              </p>
            </div>

            {result.contradictions.length > 0 && (
              <div className="notice stack" style={{ gap: 4 }}>
                <b>Discrepancies &amp; Rule Warnings</b>
                {result.contradictions.map((c, i) => (
                  <p key={i} style={{ margin: 0 }}>
                    • {c}
                  </p>
                ))}
              </div>
            )}

            {result.missingFields.length > 0 && (
              <div className="notice stack" style={{ gap: 4 }}>
                <b>Missing Information to Confirm Eligibility</b>
                {result.missingFields.map((m, i) => (
                  <p key={i} style={{ margin: 0 }}>
                    • {m}
                  </p>
                ))}
              </div>
            )}

            {result.sources.length > 0 && (
              <div className="stack" style={{ gap: 6 }}>
                <h3 style={{ margin: 0 }}>Verification Source Links</h3>
                {result.sources.map((src) => (
                  <div key={src.url} className="notice" style={{ padding: "10px 14px" }}>
                    <a
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      referrerPolicy="no-referrer"
                      className="link"
                    >
                      {src.title} <ExternalLink size={14} />
                    </a>
                    {src.evidence && (
                      <p className="hint" style={{ margin: "4px 0 0" }}>
                        {src.evidence}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {result.status==="AMBER" && <strong>Estimated points · Eligibility not confirmed</strong>}
            <EventExpiry cutoff={cutoff} now={now}/>
            {result.qrUrl && <p className="hint" style={{overflowWrap:"anywhere"}}>Decoded QR · {result.qrUrl}</p>}
            {result.registrationLink && <p className="hint" style={{overflowWrap:"anywhere"}}>Registration · {result.registrationLink}</p>}
            <div className="actions flex-wrap">
              <Registration link={result.registrationLink} cutoff={cutoff} now={now}/>
              <Link href="/login" className="secondary">
                Sign In to Track Certificates
              </Link>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
