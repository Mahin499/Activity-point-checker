"use client";

import { useEffect, useRef, useState } from "react";
import {
  Captions,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from "lucide-react";

type Cue = { start: number; end: number; text: string };

const SUBTITLE_CUES: Cue[] = [
  { start: 0, end: 5, text: "PointUp KTU — Your smarter way to track activity points." },
  {
    start: 5,
    end: 12,
    text: "Scan certificates with AI to recognize details and calculate potential KTU points.",
  },
  {
    start: 12,
    end: 19,
    text: "Know what you've earned and what you need across Group I, Group II, and Group III.",
  },
  {
    start: 19,
    end: 26,
    text: "Connect. Verify. Earn. Link your SFA code to turn provisional points into confirmed points.",
  },
  {
    start: 26,
    end: 34,
    text: "Discover your next opportunity — personalized NPTEL courses, hackathons, and workshops.",
  },
  {
    start: 34,
    end: 40.5,
    text: "Earn. Track. Achieve. Start your journey today.",
  },
];

function formatTime(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, "0")}`;
}

export function ExplainerVideo() {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const wasPlayingBeforeHide = useRef(false);

  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [captionsOn, setCaptionsOn] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [ended, setEnded] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(40);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [videoReady, setVideoReady] = useState(false);

  // Detect prefers-reduced-motion and attempt muted autoplay only when motion is allowed
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncMotion = () => {
      const reduced = mq.matches;
      setReducedMotion(reduced);
      const v = videoRef.current;
      if (!v) return;
      if (reduced) {
        if (!v.paused) v.pause();
      } else if (v.paused && !document.hidden) {
        v.muted = true;
        const attempt = v.play();
        if (attempt && typeof attempt.catch === "function") {
          attempt.catch(() => setPlaying(false));
        }
      }
    };
    syncMotion();
    mq.addEventListener("change", syncMotion);
    return () => mq.removeEventListener("change", syncMotion);
  }, []);

  // Pause when video leaves viewport or browser tab is hidden
  useEffect(() => {
    const el = containerRef.current;
    const v = videoRef.current;
    if (!el || !v) return;

    const pauseForVisibility = () => {
      if (!v.paused) {
        wasPlayingBeforeHide.current = true;
        v.pause();
      }
    };

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) {
          pauseForVisibility();
        } else if (wasPlayingBeforeHide.current && !document.hidden && !reducedMotion) {
          wasPlayingBeforeHide.current = false;
          v.play().catch(() => {});
        }
      },
      { threshold: 0.2 }
    );
    observer.observe(el);

    const onVisibility = () => {
      if (document.hidden) {
        pauseForVisibility();
      } else if (wasPlayingBeforeHide.current && !reducedMotion) {
        wasPlayingBeforeHide.current = false;
        v.play().catch(() => {});
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    const onFullscreen = () => {
      setFullscreen(document.fullscreenElement === el);
    };
    document.addEventListener("fullscreenchange", onFullscreen);

    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("fullscreenchange", onFullscreen);
    };
  }, [reducedMotion]);

  // Sync native <track> element mode with captions toggle
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !v.textTracks || v.textTracks.length === 0) return;
    for (let i = 0; i < v.textTracks.length; i++) {
      // Keep native cues hidden when rendering our accessible glass caption bar
      v.textTracks[i].mode = fullscreen && captionsOn ? "showing" : "hidden";
    }
  }, [captionsOn, fullscreen]);

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused || v.ended) {
      if (v.ended) v.currentTime = 0;
      setEnded(false);
      v.play().catch(() => {});
    } else {
      wasPlayingBeforeHide.current = false;
      v.pause();
    }
  };

  const handleReplay = () => {
    const v = videoRef.current;
    if (!v) return;
    setEnded(false);
    v.currentTime = 0;
    v.play().catch(() => {});
  };

  const toggleSound = () => {
    const v = videoRef.current;
    if (!v) return;
    const nextMuted = !muted;
    v.muted = nextMuted;
    setMuted(nextMuted);
    if (!nextMuted && v.paused) {
      v.play().catch(() => {});
    }
  };

  const toggleFullscreen = async () => {
    const el = containerRef.current;
    const v = videoRef.current as (HTMLVideoElement & {
      webkitEnterFullscreen?: () => void;
    }) | null;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (el.requestFullscreen) {
        await el.requestFullscreen();
      } else if (v?.webkitEnterFullscreen) {
        v.webkitEnterFullscreen();
      }
    } catch {
      // Ignore fullscreen denial on restricted browsers
    }
  };

  const seekTo = (nextTime: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = nextTime;
    setCurrentTime(nextTime);
    if (ended && nextTime < duration) setEnded(false);
  };

  const activeCue = SUBTITLE_CUES.find(
    (c) => currentTime >= c.start && currentTime < c.end
  );
  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <section
      ref={containerRef}
      className="glass pane explainer-card"
      aria-label="PointUp KTU 40-second product explainer"
    >
      <div className="explainer-head">
        <div>
          <span className="explainer-pill">40s Walkthrough</span>
          <h2 className="explainer-title">See how PointUp KTU works</h2>
        </div>
        <span className="explainer-meta">KTU 2024 Scheme</span>
      </div>

      <div className="explainer-stage">
        <video
          ref={videoRef}
          className="explainer-video"
          poster="/media/pointup-poster.webp"
          preload="metadata"
          playsInline
          muted={muted}
          aria-label="PointUp KTU animated explainer video"
          onClick={togglePlay}
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setDuration(d);
            setVideoReady(true);
          }}
          onCanPlay={() => setVideoReady(true)}
          onPlay={() => {
            setPlaying(true);
            setEnded(false);
          }}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setPlaying(false);
            setEnded(true);
          }}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        >
          <source src="/media/pointup-explainer.webm" type="video/webm" />
          <source src="/media/pointup-explainer.mp4" type="video/mp4" />
          <track
            kind="captions"
            src="/media/pointup-subtitles.vtt"
            srcLang="en"
            label="English"
            default
          />
        </video>

        {(!playing || ended) && (
          <button
            type="button"
            className="explainer-center-btn"
            aria-label={ended ? "Replay explainer video" : "Play explainer video"}
            onClick={ended ? handleReplay : togglePlay}
          >
            {ended ? <RotateCcw size={22} /> : <Play size={22} fill="currentColor" />}
            <span>{ended ? "Replay" : reducedMotion ? "Play video" : "Watch"}</span>
          </button>
        )}

        {captionsOn && activeCue && (playing || currentTime > 0.1) && (
          <div className="explainer-captions" aria-live="polite">
            {activeCue.text}
          </div>
        )}
      </div>

      <div className="explainer-controls" role="group" aria-label="Video playback controls">
        <button
          type="button"
          className="explainer-ctrl"
          onClick={togglePlay}
          aria-label={playing ? "Pause video" : "Play video"}
          title={playing ? "Pause" : "Play"}
        >
          {playing ? <Pause size={16} /> : <Play size={16} />}
        </button>

        <button
          type="button"
          className="explainer-ctrl"
          onClick={handleReplay}
          aria-label="Replay video"
          title="Replay"
        >
          <RotateCcw size={16} />
        </button>

        <div className="explainer-scrubber">
          <input
            type="range"
            min={0}
            max={duration}
            step={0.1}
            value={currentTime}
            onChange={(e) => seekTo(Number(e.target.value))}
            aria-label="Seek video timeline"
            style={{
              background: `linear-gradient(90deg, var(--accent) ${progressPct}%, color-mix(in srgb, var(--ink) 16%, transparent) ${progressPct}%)`,
            }}
          />
          <span className="explainer-time">
            {formatTime(currentTime)} / {formatTime(duration)}
          </span>
        </div>

        <button
          type="button"
          className={`explainer-ctrl${!muted ? " active" : ""}`}
          onClick={toggleSound}
          aria-label={muted ? "Unmute sound" : "Mute sound"}
          aria-pressed={!muted}
          title={muted ? "Turn sound on" : "Mute sound"}
        >
          {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
        </button>

        <button
          type="button"
          className={`explainer-ctrl${captionsOn ? " active" : ""}`}
          onClick={() => setCaptionsOn((v) => !v)}
          aria-label={captionsOn ? "Hide subtitles" : "Show subtitles"}
          aria-pressed={captionsOn}
          title="Subtitles"
        >
          <Captions size={16} />
        </button>

        <button
          type="button"
          className="explainer-ctrl"
          onClick={toggleFullscreen}
          aria-label={fullscreen ? "Exit fullscreen" : "Fullscreen"}
          title={fullscreen ? "Exit fullscreen" : "Fullscreen"}
        >
          {fullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
        </button>
      </div>

      <p className="explainer-note">
        {reducedMotion && !playing
          ? "Autoplay paused for reduced-motion preference · "
          : !videoReady
            ? "Loading preview · "
            : ""}
        Sample data shown · Independent student tool, not officially endorsed by KTU.
      </p>
    </section>
  );
}
