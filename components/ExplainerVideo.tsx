"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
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

const SOURCES = [
  { src: "/media/pointup-explainer.mp4", type: "video/mp4" },
  { src: "/media/pointup-explainer.webm", type: "video/webm" },
] as const;

function formatTime(sec: number) {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const s = Math.floor(sec);
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, "0")}`;
}

export function ExplainerVideo() {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const wasPlayingBeforeHide = useRef(false);

  const [sourceIndex, setSourceIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [captionsOn, setCaptionsOn] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [ended, setEnded] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [playbackError, setPlaybackError] = useState("");
  const [videoReady, setVideoReady] = useState(false);

  const activeSource = SOURCES[sourceIndex] ?? SOURCES[0];

  const syncVideoState = useCallback((v: HTMLVideoElement) => {
    if (Number.isFinite(v.duration) && v.duration > 0) {
      setDuration(v.duration);
    }
    if (Number.isFinite(v.currentTime)) {
      setCurrentTime(v.currentTime);
    }
    if (v.readyState >= 1) {
      setVideoReady(true);
    }
    setPlaying(!v.paused && !v.ended);
  }, []);

  const attachVideoRef = useCallback(
    (el: HTMLVideoElement | null) => {
      videoRef.current = el;
      if (el) {
        // React omits HTML `muted` attribute in SSR; enforce synchronously before autoplay
        el.defaultMuted = true;
        el.muted = muted;
        el.playsInline = true;
        syncVideoState(el);
      }
    },
    [muted, syncVideoState],
  );

  const attemptMutedPlay = useCallback(async () => {
    const v = videoRef.current;
    if (!v || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    v.defaultMuted = true;
    v.muted = true;
    try {
      await v.play();
      setAutoplayBlocked(false);
      setPlaybackError("");
    } catch {
      setPlaying(false);
      setAutoplayBlocked(true);
    }
  }, []);

  // Detect prefers-reduced-motion and start muted autoplay when allowed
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
        void attemptMutedPlay();
      }
    };
    syncMotion();
    mq.addEventListener("change", syncMotion);
    return () => mq.removeEventListener("change", syncMotion);
  }, [attemptMutedPlay]);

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
        } else if (
          wasPlayingBeforeHide.current &&
          !document.hidden &&
          !window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ) {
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
      } else if (
        wasPlayingBeforeHide.current &&
        !window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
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
  }, []);

  // Sync native <track> element mode with captions toggle
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !v.textTracks || v.textTracks.length === 0) return;
    for (let i = 0; i < v.textTracks.length; i++) {
      v.textTracks[i].mode = fullscreen && captionsOn ? "showing" : "hidden";
    }
  }, [captionsOn, fullscreen]);

  const handleMediaError = () => {
    if (sourceIndex + 1 < SOURCES.length) {
      setSourceIndex((idx) => idx + 1);
      setPlaybackError("");
      setVideoReady(false);
    } else {
      setPlaying(false);
      setPlaybackError("Unable to play the walkthrough video in this browser.");
    }
  };

  const retryPlayback = () => {
    setPlaybackError("");
    setSourceIndex(0);
    setVideoReady(false);
    const v = videoRef.current;
    if (!v) return;
    v.load();
    v.play().catch(() => setAutoplayBlocked(true));
  };

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v || playbackError) return;
    if (v.paused || v.ended) {
      if (v.ended) v.currentTime = 0;
      setEnded(false);
      setAutoplayBlocked(false);
      v.play().catch(() => setAutoplayBlocked(true));
    } else {
      wasPlayingBeforeHide.current = false;
      v.pause();
    }
  };

  const handleReplay = () => {
    const v = videoRef.current;
    if (!v) return;
    setPlaybackError("");
    setEnded(false);
    setAutoplayBlocked(false);
    v.currentTime = 0;
    setCurrentTime(0);
    v.play().catch(() => setAutoplayBlocked(true));
  };

  const toggleSound = () => {
    const v = videoRef.current;
    if (!v) return;
    const nextMuted = !muted;
    v.muted = nextMuted;
    setMuted(nextMuted);
    if (!nextMuted && v.paused) {
      v.play().catch(() => setAutoplayBlocked(true));
    }
  };

  const toggleFullscreen = async () => {
    const el = containerRef.current;
    const v = videoRef.current as
      | (HTMLVideoElement & { webkitEnterFullscreen?: () => void })
      | null;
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
      // Ignore fullscreen denial
    }
  };

  const seekTo = (nextTime: number) => {
    const v = videoRef.current;
    if (!v || !Number.isFinite(duration) || duration <= 0) return;
    const clamped = Math.max(0, Math.min(duration, nextTime));
    v.currentTime = clamped;
    setCurrentTime(clamped);
    if (ended && clamped < duration) setEnded(false);
  };

  const activeCue = SUBTITLE_CUES.find(
    (c) => currentTime >= c.start && currentTime < c.end
  );
  const effectiveDuration = duration > 0 ? duration : 40;
  const progressPct = Math.min(100, (currentTime / effectiveDuration) * 100);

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
          key={activeSource.src}
          ref={attachVideoRef}
          className="explainer-video"
          src={activeSource.src}
          poster="/media/pointup-poster.webp"
          preload="metadata"
          autoPlay={!reducedMotion}
          loop
          playsInline
          muted={muted}
          aria-label="PointUp KTU animated explainer video"
          onClick={togglePlay}
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            syncVideoState(v);
            setPlaybackError("");
            if (!reducedMotion && v.paused && !document.hidden) {
              void attemptMutedPlay();
            }
          }}
          onLoadedData={(e) => {
            syncVideoState(e.currentTarget);
          }}
          onDurationChange={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setDuration(d);
          }}
          onCanPlay={(e) => {
            syncVideoState(e.currentTarget);
            setPlaybackError("");
          }}
          onPlay={(e) => {
            syncVideoState(e.currentTarget);
            setEnded(false);
            setAutoplayBlocked(false);
          }}
          onPause={(e) => syncVideoState(e.currentTarget)}
          onEnded={() => {
            setPlaying(false);
            setEnded(true);
          }}
          onTimeUpdate={(e) => syncVideoState(e.currentTarget)}
          onError={handleMediaError}
        >
          <track
            kind="captions"
            src="/media/pointup-subtitles.vtt"
            srcLang="en"
            label="English"
            default
          />
        </video>

        {playbackError ? (
          <div className="explainer-error" role="alert">
            <AlertCircle size={20} />
            <span>{playbackError}</span>
            <button type="button" className="explainer-center-btn static" onClick={retryPlayback}>
              <RotateCcw size={16} />
              <span>Retry</span>
            </button>
          </div>
        ) : (!playing || ended || autoplayBlocked) && (
          <button
            type="button"
            className="explainer-center-btn"
            aria-label={ended ? "Replay explainer video" : "Play Video"}
            onClick={ended ? handleReplay : togglePlay}
          >
            {ended ? <RotateCcw size={22} /> : <Play size={22} fill="currentColor" />}
            <span>{ended ? "Replay Video" : "Play Video"}</span>
          </button>
        )}

        {captionsOn && activeCue && !playbackError && (playing || currentTime > 0.05) && (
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
          disabled={!!playbackError}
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
            max={effectiveDuration}
            step={0.1}
            value={Math.min(currentTime, effectiveDuration)}
            onChange={(e) => seekTo(Number(e.target.value))}
            disabled={!videoReady || !!playbackError}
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
          : !videoReady && !playbackError
            ? "Loading preview · "
            : ""}
        Sample data shown · Independent student tool, not officially endorsed by KTU.
      </p>
    </section>
  );
}
