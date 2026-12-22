import React from "react";
import {
  AbsoluteFill,
  Audio,
  Easing,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

const FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, Inter, sans-serif';

const BRAND = {
  blue: "#0879f9",
  blueDeep: "#0056fa",
  cyan: "#43bcff",
  purple: "#8651ed",
  teal: "#009e88",
  amber: "#b86e00",
  amberBg: "rgba(250, 151, 0, 0.14)",
  ink: "#0e1d36",
  muted: "#4d6487",
};

const glassStyle: React.CSSProperties = {
  background:
    "linear-gradient(145deg, rgba(255,255,255,0.88), rgba(244,249,255,0.72))",
  backdropFilter: "blur(24px)",
  border: "1.5px solid rgba(255,255,255,0.92)",
  boxShadow:
    "0 28px 65px rgba(10, 56, 130, 0.14), inset 0 1px 0 rgba(255,255,255,0.95)",
  borderRadius: 34,
};

const PointUpMark: React.FC<{ size?: number }> = ({ size = 108 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    style={{
      filter: "drop-shadow(0 18px 34px rgba(0, 86, 250, 0.34))",
      flexShrink: 0,
    }}
  >
    <defs>
      <linearGradient id="pointupGrad" x2="0.7" y2="1">
        <stop stopColor="#43bcff" />
        <stop offset="1" stopColor="#0056fa" />
      </linearGradient>
    </defs>
    <rect x="1" y="1" width="62" height="62" rx="18" fill="url(#pointupGrad)" />
    <path
      d="M13 37 30 15Q32 12 35 15L52 37 42 37 32 25 23 37Z"
      fill="white"
    />
    <path
      d="M19 49 32 32 45 49 36 49 32 44 28 49Z"
      fill="#c5efff"
    />
  </svg>
);

const SceneEnvelope: React.FC<{
  duration: number;
  children: React.ReactNode;
}> = ({ duration, children }) => {
  const frame = useCurrentFrame();
  const fadeIn = interpolate(frame, [0, 14], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const fadeOut = interpolate(frame, [duration - 14, duration], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const slideY = interpolate(frame, [0, 16], [18, 0], {
    easing: Easing.out(Easing.cubic),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return (
    <AbsoluteFill
      style={{
        opacity: Math.min(fadeIn, fadeOut),
        transform: `translateY(${slideY}px)`,
        padding: "64px 96px",
        justifyContent: "center",
      }}
    >
      {children}
    </AbsoluteFill>
  );
};

const SceneTag: React.FC<{ label: string }> = ({ label }) => (
  <div
    style={{
      display: "inline-flex",
      alignItems: "center",
      gap: 10,
      padding: "10px 20px",
      borderRadius: 999,
      background: "rgba(8, 121, 249, 0.11)",
      border: "1px solid rgba(8, 121, 249, 0.24)",
      color: BRAND.blueDeep,
      fontSize: 20,
      fontWeight: 700,
      letterSpacing: "0.02em",
      width: "fit-content",
    }}
  >
    <span
      style={{
        width: 10,
        height: 10,
        borderRadius: 999,
        background: `linear-gradient(135deg, ${BRAND.cyan}, ${BRAND.blueDeep})`,
      }}
    />
    {label}
  </div>
);

/* ---------------- SCENE 1: HERO LOGO (0 - 5s / 0 - 150f) ---------------- */
const Scene1Intro: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const logoPop = spring({ frame, fps, config: { damping: 14, stiffness: 110 } });
  const textIn = spring({ frame: frame - 18, fps, config: { damping: 16 } });
  const cardOrbitA = Math.sin(frame * 0.05) * 14;
  const cardOrbitB = Math.cos(frame * 0.045) * 16;

  return (
    <SceneEnvelope duration={150}>
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          perspective: 1200,
        }}
      >
        {/* Floating decorative 3D glass certificate chips */}
        <div
          style={{
            ...glassStyle,
            position: "absolute",
            left: 48,
            top: 90,
            padding: "20px 26px",
            transform: `translateY(${cardOrbitA}px) rotateY(14deg) rotateZ(-4deg)`,
            textAlign: "left",
            width: 310,
          }}
        >
          <div style={{ fontSize: 16, fontWeight: 700, color: BRAND.blue }}>
            KTU 2024 SCHEME
          </div>
          <div style={{ fontSize: 23, fontWeight: 700, color: BRAND.ink, marginTop: 6 }}>
            Group II · TechFest
          </div>
          <div style={{ fontSize: 18, color: BRAND.muted, marginTop: 4 }}>
            +15 Confirmed Points
          </div>
        </div>

        <div
          style={{
            ...glassStyle,
            position: "absolute",
            right: 54,
            bottom: 105,
            padding: "20px 26px",
            transform: `translateY(${cardOrbitB}px) rotateY(-14deg) rotateZ(4deg)`,
            textAlign: "left",
            width: 320,
          }}
        >
          <div style={{ fontSize: 16, fontWeight: 700, color: BRAND.teal }}>
            AI + RULES ENGINE
          </div>
          <div style={{ fontSize: 23, fontWeight: 700, color: BRAND.ink, marginTop: 6 }}>
            Instant Eligibility Check
          </div>
          <div style={{ fontSize: 18, color: BRAND.muted, marginTop: 4 }}>
            Zero guesswork before submission
          </div>
        </div>

        <div
          style={{
            transform: `scale(${0.7 + 0.3 * logoPop}) rotateX(${(1 - logoPop) * 18}deg)`,
            display: "flex",
            alignItems: "center",
            gap: 28,
            padding: "26px 46px",
            ...glassStyle,
            borderRadius: 42,
          }}
        >
          <PointUpMark size={118} />
          <div style={{ textAlign: "left" }}>
            <div
              style={{
                fontSize: 66,
                fontWeight: 800,
                letterSpacing: "-0.04em",
                color: BRAND.ink,
                lineHeight: 1,
              }}
            >
              PointUp{" "}
              <span
                style={{
                  background: `linear-gradient(120deg, ${BRAND.cyan}, ${BRAND.blueDeep})`,
                  WebkitBackgroundClip: "text",
                  color: "transparent",
                }}
              >
                KTU
              </span>
            </div>
            <div style={{ fontSize: 23, fontWeight: 600, color: BRAND.muted, marginTop: 8 }}>
              Activity Point Companion
            </div>
          </div>
        </div>

        <h1
          style={{
            marginTop: 52,
            marginBottom: 0,
            fontSize: 64,
            fontWeight: 800,
            letterSpacing: "-0.035em",
            lineHeight: 1.12,
            color: BRAND.ink,
            maxWidth: 1120,
            opacity: textIn,
            transform: `translateY(${(1 - textIn) * 24}px)`,
          }}
        >
          Your smarter way to track activity points.
        </h1>
      </div>
    </SceneEnvelope>
  );
};

/* ---------------- SCENE 2: AI SCANNING (5 - 12s / 210f) ---------------- */
const Scene2Scan: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const phoneIn = spring({ frame, fps, config: { damping: 16 } });
  const laserCycle = interpolate(frame, [20, 95, 140], [12, 88, 18], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const laserOpacity = frame > 148 ? interpolate(frame, [148, 165], [1, 0], { extrapolateRight: "clamp" }) : 1;
  const aiReveal = spring({ frame: frame - 82, fps, config: { damping: 16 } });

  const fields = [
    { label: "Event Recognized", value: "TechSpark '26 National Hackathon" },
    { label: "Organiser", value: "ABCD Engineering College" },
    { label: "KTU Rule Matched", value: "Group II · Rule 2.1 (State Scope)" },
    { label: "Calculated Estimate", value: "+20 Provisional Points", highlight: true },
  ];

  return (
    <SceneEnvelope duration={210}>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1.05fr 0.95fr",
          alignItems: "center",
          gap: 64,
          perspective: 1400,
        }}
      >
        {/* Left copy + AI Result Card */}
        <div style={{ display: "flex", flexDirection: "column", gap: 26 }}>
          <SceneTag label="AI Certificate Recognition" />
          <h2
            style={{
              margin: 0,
              fontSize: 64,
              fontWeight: 800,
              letterSpacing: "-0.035em",
              lineHeight: 1.08,
              color: BRAND.ink,
            }}
          >
            Scan certificates with AI.
          </h2>
          <p style={{ margin: 0, fontSize: 26, lineHeight: 1.45, color: BRAND.muted }}>
            Upload any certificate or poster. AI extracts event scope and
            evaluates exact KTU 2024 Scheme rules automatically.
          </p>

          <div
            style={{
              ...glassStyle,
              padding: 32,
              opacity: aiReveal,
              transform: `translateY(${(1 - aiReveal) * 28}px)`,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 18,
              }}
            >
              <span style={{ fontSize: 19, fontWeight: 700, color: BRAND.blueDeep }}>
                DETECTED KTU ASSESSMENT
              </span>
              <span
                style={{
                  fontSize: 17,
                  fontWeight: 700,
                  padding: "6px 14px",
                  borderRadius: 999,
                  background: BRAND.amberBg,
                  color: BRAND.amber,
                }}
              >
                Pending SFA Review
              </span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 18 }}>
              {fields.map((f, idx) => {
                const fIn = spring({
                  frame: frame - (92 + idx * 10),
                  fps,
                  config: { damping: 18 },
                });
                return (
                  <div
                    key={f.label}
                    style={{
                      background: f.highlight
                        ? "rgba(8, 121, 249, 0.09)"
                        : "rgba(255,255,255,0.7)",
                      border: f.highlight
                        ? "1.5px solid rgba(8, 121, 249, 0.3)"
                        : "1px solid rgba(15,40,90,0.08)",
                      borderRadius: 20,
                      padding: "14px 18px",
                      opacity: fIn,
                      transform: `scale(${0.92 + 0.08 * fIn})`,
                    }}
                  >
                    <div style={{ fontSize: 15, fontWeight: 600, color: BRAND.muted }}>
                      {f.label}
                    </div>
                    <div
                      style={{
                        fontSize: 21,
                        fontWeight: 750,
                        color: f.highlight ? BRAND.blueDeep : BRAND.ink,
                        marginTop: 4,
                      }}
                    >
                      {f.value}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: 3D Smartphone Scanning Fictional Certificate */}
        <div
          style={{
            display: "flex",
            justifyContent: "center",
            transform: `rotateY(${-10 + phoneIn * 4}deg) translateY(${(1 - phoneIn) * 40}px)`,
          }}
        >
          <div
            style={{
              width: 470,
              height: 820,
              borderRadius: 56,
              padding: 18,
              background: "linear-gradient(155deg, #162847, #0b1426)",
              boxShadow: "0 40px 90px rgba(8, 28, 68, 0.35)",
              border: "3px solid rgba(255,255,255,0.28)",
              position: "relative",
            }}
          >
            <div
              style={{
                width: "100%",
                height: "100%",
                borderRadius: 42,
                background: "linear-gradient(180deg, #eff6ff, #ffffff)",
                padding: 28,
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                position: "relative",
                overflow: "hidden",
              }}
            >
              {/* Dynamic Island */}
              <div
                style={{
                  width: 130,
                  height: 30,
                  borderRadius: 99,
                  background: "#0b1426",
                  margin: "0 auto",
                }}
              />

              {/* Fictional Certificate inside Camera Viewfinder */}
              <div
                style={{
                  position: "relative",
                  borderRadius: 28,
                  padding: 28,
                  background: "#ffffff",
                  border: "2px solid #d6e6ff",
                  boxShadow: "0 16px 40px rgba(8, 121, 249, 0.12)",
                  textAlign: "center",
                }}
              >
                <div
                  style={{
                    fontSize: 14,
                    fontWeight: 800,
                    letterSpacing: "0.12em",
                    color: BRAND.blueDeep,
                  }}
                >
                  CERTIFICATE OF PARTICIPATION
                </div>
                <div
                  style={{
                    fontSize: 28,
                    fontWeight: 800,
                    color: BRAND.ink,
                    marginTop: 14,
                  }}
                >
                  TechSpark &apos;26
                </div>
                <div style={{ fontSize: 17, color: BRAND.muted, marginTop: 8 }}>
                  Awarded to <b style={{ color: BRAND.ink }}>Aarav Menon</b> (S5 CSE)
                </div>
                <div style={{ fontSize: 16, color: BRAND.muted, marginTop: 6 }}>
                  ABCD Engineering College · IEEE Chapter
                </div>
                <div
                  style={{
                    marginTop: 22,
                    paddingTop: 16,
                    borderTop: "1px dashed #c8dbf7",
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: 15,
                    fontWeight: 600,
                    color: BRAND.muted,
                  }}
                >
                  <span>Mode: State Hackathon</span>
                  <span>2026 Edition</span>
                </div>

                {/* Animated Laser Scan Sweep */}
                <div
                  style={{
                    position: "absolute",
                    left: 10,
                    right: 10,
                    top: `${laserCycle}%`,
                    height: 5,
                    borderRadius: 99,
                    background: `linear-gradient(90deg, transparent, ${BRAND.cyan}, ${BRAND.blueDeep}, ${BRAND.cyan}, transparent)`,
                    boxShadow: "0 0 26px 6px rgba(67, 188, 255, 0.75)",
                    opacity: laserOpacity,
                  }}
                />
              </div>

              <div
                style={{
                  borderRadius: 24,
                  padding: "18px 22px",
                  background: `linear-gradient(135deg, ${BRAND.blue}, ${BRAND.blueDeep})`,
                  color: "white",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  fontWeight: 700,
                  fontSize: 20,
                }}
              >
                <span>Rule 2.1 Matched</span>
                <span>+20 pts</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </SceneEnvelope>
  );
};

/* ---------------- SCENE 3: STUDENT DASHBOARD (12 - 19s / 210f) ---------------- */
const Scene3Dashboard: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const progressAnim = interpolate(frame, [10, 95], [0, 78], {
    easing: Easing.out(Easing.cubic),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const radius = 128;
  const circ = 2 * Math.PI * radius;
  const dashOffset = circ * (1 - progressAnim / 100);

  const groups = [
    { name: "Group I", desc: "National Initiatives & Sports", earned: 18, cap: 40, color: BRAND.blue },
    { name: "Group II", desc: "Technical Events & Hackathons", earned: 35, cap: 40, color: BRAND.purple },
    { name: "Group III", desc: "Research, NPTEL & Entrepreneurship", earned: 25, cap: 40, color: BRAND.teal },
  ];

  return (
    <SceneEnvelope duration={210}>
      <div style={{ display: "flex", flexDirection: "column", gap: 38 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <SceneTag label="Real-Time KTU Tracker" />
            <h2
              style={{
                margin: 0,
                fontSize: 60,
                fontWeight: 800,
                letterSpacing: "-0.035em",
                color: BRAND.ink,
              }}
            >
              Know what you&apos;ve earned and what you need.
            </h2>
          </div>
          <div style={{ fontSize: 22, fontWeight: 700, color: BRAND.muted }}>
            Aarav Menon · S5 CSE
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "460px 1fr", gap: 38 }}>
          {/* Progress Ring Card */}
          <div
            style={{
              ...glassStyle,
              padding: 40,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 26,
            }}
          >
            <div style={{ position: "relative", width: 300, height: 300 }}>
              <svg width="300" height="300" viewBox="0 0 300 300">
                <defs>
                  <linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor={BRAND.cyan} />
                    <stop offset="100%" stopColor={BRAND.blueDeep} />
                  </linearGradient>
                </defs>
                <circle
                  cx="150"
                  cy="150"
                  r={radius}
                  fill="none"
                  stroke="rgba(8, 121, 249, 0.12)"
                  strokeWidth="26"
                />
                <circle
                  cx="150"
                  cy="150"
                  r={radius}
                  fill="none"
                  stroke="url(#ringGrad)"
                  strokeWidth="26"
                  strokeLinecap="round"
                  strokeDasharray={circ}
                  strokeDashoffset={dashOffset}
                  transform="rotate(-90 150 150)"
                />
              </svg>
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <div style={{ fontSize: 76, fontWeight: 850, color: BRAND.ink, lineHeight: 1 }}>
                  {Math.round(progressAnim)}
                </div>
                <div style={{ fontSize: 22, fontWeight: 600, color: BRAND.muted, marginTop: 6 }}>
                  of 100 pts tracked
                </div>
              </div>
            </div>

            <div style={{ display: "flex", gap: 18, width: "100%" }}>
              <div
                style={{
                  flex: 1,
                  padding: "16px 18px",
                  borderRadius: 22,
                  background: "rgba(8, 121, 249, 0.1)",
                  textAlign: "center",
                }}
              >
                <div style={{ fontSize: 16, fontWeight: 600, color: BRAND.muted }}>Confirmed</div>
                <div style={{ fontSize: 30, fontWeight: 800, color: BRAND.blueDeep }}>58 pts</div>
              </div>
              <div
                style={{
                  flex: 1,
                  padding: "16px 18px",
                  borderRadius: 22,
                  background: BRAND.amberBg,
                  textAlign: "center",
                }}
              >
                <div style={{ fontSize: 16, fontWeight: 600, color: BRAND.amber }}>Provisional</div>
                <div style={{ fontSize: 30, fontWeight: 800, color: BRAND.amber }}>20 pts</div>
              </div>
            </div>
          </div>

          {/* Group I / II / III Breakdown */}
          <div style={{ display: "flex", flexDirection: "column", gap: 24, justifyContent: "center" }}>
            {groups.map((g, idx) => {
              const barSpring = spring({
                frame: frame - (16 + idx * 14),
                fps,
                config: { damping: 18 },
              });
              const val = Math.round(g.earned * barSpring);
              return (
                <div key={g.name} style={{ ...glassStyle, padding: "28px 34px" }}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "baseline",
                      marginBottom: 16,
                    }}
                  >
                    <div>
                      <span style={{ fontSize: 28, fontWeight: 800, color: BRAND.ink }}>
                        {g.name}
                      </span>
                      <span style={{ fontSize: 20, color: BRAND.muted, marginLeft: 16 }}>
                        {g.desc}
                      </span>
                    </div>
                    <div style={{ fontSize: 28, fontWeight: 800, color: g.color }}>
                      {val} <span style={{ fontSize: 19, color: BRAND.muted }}>/ {g.cap} max</span>
                    </div>
                  </div>
                  <div
                    style={{
                      height: 16,
                      borderRadius: 999,
                      background: "rgba(14, 29, 54, 0.08)",
                      overflow: "hidden",
                    }}
                  >
                    <div
                      style={{
                        width: `${(g.earned / g.cap) * 100 * barSpring}%`,
                        height: "100%",
                        borderRadius: 999,
                        background: g.color,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </SceneEnvelope>
  );
};

/* ---------------- SCENE 4: SFA VERIFICATION (19 - 26s / 210f) ---------------- */
const Scene4SFA: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const code = "SFA-8492-KTU";
  const typedCount = Math.min(
    code.length,
    Math.max(0, Math.floor(interpolate(frame, [10, 62], [0, code.length])))
  );
  const approved = frame >= 112;
  const approveMorph = spring({
    frame: frame - 112,
    fps,
    config: { damping: 14, stiffness: 120 },
  });

  const confirmedPts = Math.round(58 + 20 * approveMorph);
  const provisionalPts = Math.round(20 * (1 - approveMorph));

  return (
    <SceneEnvelope duration={210}>
      <div style={{ display: "flex", flexDirection: "column", gap: 38 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 16, alignItems: "center", textAlign: "center" }}>
          <SceneTag label="Faculty Advisor Approval" />
          <h2
            style={{
              margin: 0,
              fontSize: 64,
              fontWeight: 800,
              letterSpacing: "-0.035em",
              color: BRAND.ink,
            }}
          >
            Connect. Verify. Earn.
          </h2>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 120px 1fr",
            alignItems: "center",
            gap: 24,
          }}
        >
          {/* Left Card: SFA Code Linking */}
          <div style={{ ...glassStyle, padding: 38, display: "flex", flexDirection: "column", gap: 22 }}>
            <div style={{ fontSize: 18, fontWeight: 700, color: BRAND.muted }}>
              STEP 1 · LINK FACULTY ADVISOR
            </div>
            <div style={{ fontSize: 28, fontWeight: 800, color: BRAND.ink }}>
              Enter your SFA Linking Code
            </div>
            <div
              style={{
                borderRadius: 22,
                padding: "22px 26px",
                background: "#ffffff",
                border: `2px solid ${frame > 65 ? BRAND.blue : "rgba(14,29,54,0.14)"}`,
                fontSize: 36,
                fontWeight: 800,
                letterSpacing: "0.08em",
                color: BRAND.ink,
                fontFamily: "monospace",
              }}
            >
              {code.slice(0, typedCount)}
              <span style={{ opacity: frame % 20 < 10 ? 1 : 0, color: BRAND.blue }}>|</span>
            </div>
            <div
              style={{
                borderRadius: 20,
                padding: "18px 24px",
                background:
                  frame >= 78
                    ? `linear-gradient(135deg, ${BRAND.blue}, ${BRAND.blueDeep})`
                    : "rgba(8, 121, 249, 0.14)",
                color: frame >= 78 ? "white" : BRAND.blueDeep,
                fontSize: 22,
                fontWeight: 750,
                textAlign: "center",
              }}
            >
              {frame >= 85 ? "Sent to Prof. Divya Nair (SFA)" : "Send Certificate for Verification"}
            </div>
          </div>

          {/* Center Animated Arrow */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              transform: `scale(${0.9 + 0.15 * Math.sin(frame * 0.12)})`,
            }}
          >
            <div
              style={{
                width: 84,
                height: 84,
                borderRadius: 999,
                background: approved
                  ? `linear-gradient(135deg, ${BRAND.cyan}, ${BRAND.blueDeep})`
                  : "rgba(255,255,255,0.9)",
                boxShadow: "0 16px 38px rgba(8, 121, 249, 0.24)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 38,
                fontWeight: 800,
                color: approved ? "white" : BRAND.blueDeep,
              }}
            >
              {approved ? "✓" : "→"}
            </div>
          </div>

          {/* Right Card: Provisional Brown -> Confirmed Blue */}
          <div
            style={{
              ...glassStyle,
              padding: 38,
              border: approved
                ? `2px solid ${BRAND.blue}`
                : "2px solid rgba(184, 110, 0, 0.4)",
              display: "flex",
              flexDirection: "column",
              gap: 22,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <span style={{ fontSize: 18, fontWeight: 700, color: BRAND.muted }}>
                CERTIFICATE STATUS
              </span>
              <span
                style={{
                  fontSize: 18,
                  fontWeight: 800,
                  padding: "8px 18px",
                  borderRadius: 999,
                  background: approved ? "rgba(8, 121, 249, 0.14)" : BRAND.amberBg,
                  color: approved ? BRAND.blueDeep : BRAND.amber,
                }}
              >
                {approved ? "Confirmed · SFA Approved" : "Provisional · Pending SFA"}
              </span>
            </div>

            <div style={{ fontSize: 30, fontWeight: 800, color: BRAND.ink }}>
              TechSpark &apos;26 Hackathon
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 18 }}>
              <div
                style={{
                  padding: 20,
                  borderRadius: 22,
                  background: BRAND.amberBg,
                  opacity: Math.max(0.32, 1 - approveMorph * 0.68),
                }}
              >
                <div style={{ fontSize: 16, fontWeight: 700, color: BRAND.amber }}>
                  Provisional Points
                </div>
                <div style={{ fontSize: 38, fontWeight: 850, color: BRAND.amber, marginTop: 4 }}>
                  {provisionalPts} pts
                </div>
              </div>
              <div
                style={{
                  padding: 20,
                  borderRadius: 22,
                  background: approved
                    ? `linear-gradient(135deg, rgba(67,188,255,0.22), rgba(0,86,250,0.16))`
                    : "rgba(8,121,249,0.08)",
                  border: approved ? `1.5px solid ${BRAND.blue}` : "none",
                }}
              >
                <div style={{ fontSize: 16, fontWeight: 700, color: BRAND.blueDeep }}>
                  Confirmed Points
                </div>
                <div style={{ fontSize: 38, fontWeight: 850, color: BRAND.blueDeep, marginTop: 4 }}>
                  {confirmedPts} pts
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </SceneEnvelope>
  );
};

/* ---------------- SCENE 5: EXPLORE OPPORTUNITIES (26 - 34s / 240f) ---------------- */
const Scene5Explore: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const cards = [
    {
      badge: "NPTEL · OPEN ENROLLMENT",
      title: "Introduction to Machine Learning",
      org: "IIT Madras · 12 Weeks",
      pts: "+15 pts Potential",
      reason: "Matched for S5 CSE · Group III",
      accent: BRAND.blueDeep,
    },
    {
      badge: "HACKATHON · STATE SCOPE",
      title: "Kerala Innovation Challenge '26",
      org: "IEEE Kerala Section · Hybrid",
      pts: "+20 pts Potential",
      reason: "Covers remaining Group II cap",
      accent: BRAND.purple,
    },
    {
      badge: "WORKSHOP · HANDS-ON",
      title: "Cloud Native & Edge Systems",
      org: "IIT Bombay Spoken Tutorial",
      pts: "+10 pts Potential",
      reason: "Skill Development · Group III",
      accent: BRAND.teal,
    },
  ];

  return (
    <SceneEnvelope duration={240}>
      <div style={{ display: "flex", flexDirection: "column", gap: 40 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <SceneTag label="Personalized Branch Recommendations" />
            <h2
              style={{
                margin: 0,
                fontSize: 64,
                fontWeight: 800,
                letterSpacing: "-0.035em",
                color: BRAND.ink,
              }}
            >
              Discover your next opportunity.
            </h2>
          </div>
          <div
            style={{
              ...glassStyle,
              borderRadius: 999,
              padding: "12px 24px",
              fontSize: 21,
              fontWeight: 700,
              color: BRAND.blueDeep,
            }}
          >
            S5 CSE · 22 pts needed
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 32, perspective: 1200 }}>
          {cards.map((c, idx) => {
            const cardIn = spring({
              frame: frame - (12 + idx * 18),
              fps,
              config: { damping: 16 },
            });
            const floatY = Math.sin(frame * 0.05 + idx * 1.4) * 6;
            return (
              <div
                key={c.title}
                style={{
                  ...glassStyle,
                  padding: 36,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: 24,
                  minHeight: 440,
                  opacity: cardIn,
                  transform: `translateY(${(1 - cardIn) * 44 + floatY}px) rotateX(${(1 - cardIn) * 10}deg)`,
                }}
              >
                <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                  <span
                    style={{
                      fontSize: 15,
                      fontWeight: 800,
                      color: c.accent,
                      letterSpacing: "0.05em",
                    }}
                  >
                    {c.badge}
                  </span>
                  <div style={{ fontSize: 32, fontWeight: 800, color: BRAND.ink, lineHeight: 1.2 }}>
                    {c.title}
                  </div>
                  <div style={{ fontSize: 21, fontWeight: 600, color: BRAND.muted }}>{c.org}</div>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  <div
                    style={{
                      fontSize: 19,
                      fontWeight: 600,
                      color: BRAND.ink,
                      padding: "12px 16px",
                      borderRadius: 18,
                      background: "rgba(255,255,255,0.75)",
                    }}
                  >
                    {c.reason}
                  </div>
                  <div
                    style={{
                      fontSize: 24,
                      fontWeight: 800,
                      color: "white",
                      padding: "14px 20px",
                      borderRadius: 20,
                      background: c.accent,
                      textAlign: "center",
                    }}
                  >
                    {c.pts}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </SceneEnvelope>
  );
};

/* ---------------- SCENE 6: OUTRO (34 - 40s / 180f) ---------------- */
const Scene6Outro: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const logoIn = spring({ frame, fps, config: { damping: 14 } });
  const words = ["Earn.", "Track.", "Achieve."];
  const ctaIn = spring({ frame: frame - 72, fps, config: { damping: 18 } });

  return (
    <SceneEnvelope duration={180}>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          height: "100%",
          gap: 34,
        }}
      >
        <div
          style={{
            transform: `scale(${0.8 + 0.2 * logoIn})`,
            display: "flex",
            alignItems: "center",
            gap: 24,
            ...glassStyle,
            padding: "22px 42px",
            borderRadius: 38,
          }}
        >
          <PointUpMark size={96} />
          <div style={{ fontSize: 58, fontWeight: 850, color: BRAND.ink, letterSpacing: "-0.04em" }}>
            PointUp <span style={{ color: BRAND.blueDeep }}>KTU</span>
          </div>
        </div>

        <div style={{ display: "flex", gap: 28, alignItems: "center" }}>
          {words.map((w, idx) => {
            const wIn = spring({
              frame: frame - (16 + idx * 14),
              fps,
              config: { damping: 15 },
            });
            return (
              <span
                key={w}
                style={{
                  fontSize: 82,
                  fontWeight: 850,
                  letterSpacing: "-0.04em",
                  color: idx === 2 ? BRAND.blueDeep : BRAND.ink,
                  opacity: wIn,
                  transform: `translateY(${(1 - wIn) * 28}px)`,
                }}
              >
                {w}
              </span>
            );
          })}
        </div>

        <div
          style={{
            opacity: ctaIn,
            transform: `scale(${0.92 + 0.08 * ctaIn})`,
            padding: "20px 44px",
            borderRadius: 999,
            background: `linear-gradient(135deg, ${BRAND.cyan}, ${BRAND.blueDeep})`,
            color: "white",
            fontSize: 34,
            fontWeight: 800,
            boxShadow: "0 20px 48px rgba(0, 86, 250, 0.34)",
          }}
        >
          Start your journey today.
        </div>

        <div
          style={{
            position: "absolute",
            bottom: 32,
            fontSize: 17,
            color: BRAND.muted,
            fontWeight: 500,
          }}
        >
          Independent student & faculty tool · Not officially endorsed by APJ Abdul Kalam Technological University (KTU)
        </div>
      </div>
    </SceneEnvelope>
  );
};

export const PointUpExplainer: React.FC = () => {
  const frame = useCurrentFrame();
  const bgShift = Math.sin(frame * 0.015) * 40;

  return (
    <AbsoluteFill
      style={{
        fontFamily: FONT_STACK,
        background:
          "linear-gradient(135deg, #dceeff 0%, #f5f9ff 48%, #e4f1ff 100%)",
        overflow: "hidden",
      }}
    >
      {/* Ambient Animated Blue/White Glows */}
      <div
        style={{
          position: "absolute",
          width: 920,
          height: 920,
          borderRadius: 999,
          background:
            "radial-gradient(circle, rgba(67,188,255,0.38) 0%, rgba(67,188,255,0) 70%)",
          top: -280 + bgShift,
          right: -180,
        }}
      />
      <div
        style={{
          position: "absolute",
          width: 860,
          height: 860,
          borderRadius: 999,
          background:
            "radial-gradient(circle, rgba(0,86,250,0.22) 0%, rgba(0,86,250,0) 70%)",
          bottom: -260 - bgShift,
          left: -180,
        }}
      />

      <Audio src={staticFile("soundtrack.wav")} />

      <Sequence from={0} durationInFrames={150}>
        <Scene1Intro />
      </Sequence>
      <Sequence from={150} durationInFrames={210}>
        <Scene2Scan />
      </Sequence>
      <Sequence from={360} durationInFrames={210}>
        <Scene3Dashboard />
      </Sequence>
      <Sequence from={570} durationInFrames={210}>
        <Scene4SFA />
      </Sequence>
      <Sequence from={780} durationInFrames={240}>
        <Scene5Explore />
      </Sequence>
      <Sequence from={1020} durationInFrames={180}>
        <Scene6Outro />
      </Sequence>
    </AbsoluteFill>
  );
};
