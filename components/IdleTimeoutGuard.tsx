"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export const IDLE_WARNING_MS = 9 * 60 * 1000;
export const IDLE_TIMEOUT_MS = 10 * 60 * 1000;
const ACTIVITY_SYNC_THROTTLE_MS = 45 * 1000;
const ACTIVITY_STORAGE_KEY = "pointup_last_activity";
const LOGOUT_STORAGE_KEY = "pointup_logout_event";
const CHANNEL_NAME = "pointup-session";

export async function clearAuthenticatedBrowserCaches() {
  try {
    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } catch {
    // Ignore Cache API restrictions
  }
  try {
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      reg?.active?.postMessage({ type: "CLEAR_AUTH_CACHES" });
    }
  } catch {
    // Ignore SW errors
  }
  try {
    sessionStorage.clear();
  } catch {
    // Ignore sessionStorage restrictions
  }
}

export function broadcastSignOut(reason: "timeout" | "manual") {
  const payload = { reason, at: Date.now() };
  try {
    localStorage.setItem(LOGOUT_STORAGE_KEY, JSON.stringify(payload));
    localStorage.removeItem(ACTIVITY_STORAGE_KEY);
  } catch {
    // Ignore storage quota errors
  }
  try {
    const ch = new BroadcastChannel(CHANNEL_NAME);
    ch.postMessage({ type: "logout", ...payload });
    ch.close();
  } catch {
    // BroadcastChannel unsupported
  }
}

export function IdleTimeoutGuard({ uid }: { uid?: string }) {
  const lastActiveRef = useRef<number>(0);
  const lastServerSyncRef = useRef<number>(0);
  const loggedOutRef = useRef(false);
  const warningOpenRef = useRef(false);

  const [warningOpen, setWarningOpen] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(60);
  const [signingOut, setSigningOut] = useState(false);
  const [stayingBusy, setStayingBusy] = useState(false);
  const [modalError, setModalError] = useState("");

  const performSignOut = useCallback(async (reason: "timeout" | "manual") => {
    if (loggedOutRef.current) return;
    loggedOutRef.current = true;
    warningOpenRef.current = false;
    setWarningOpen(false);
    setSigningOut(true);

    broadcastSignOut(reason);
    await clearAuthenticatedBrowserCaches();

    try {
      await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: reason === "timeout" ? "timeout-sign-out" : "sign-out",
        }),
        keepalive: true,
        cache: "no-store",
      });
    } catch {
      // Server cookie + Appwrite session may already be invalidated or offline
    }

    const target = reason === "timeout" ? "/login?reason=timeout" : "/login";
    window.location.replace(new URL(target, window.location.origin).href);
  }, []);

  const syncServerActivity = useCallback(
    async (action: "activity" | "stay-signed-in") => {
      try {
        const res = await fetch("/api/auth/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action }),
          cache: "no-store",
        });
        if (res.status === 401) {
          await performSignOut("timeout");
          return false;
        }
        return res.ok;
      } catch {
        return false;
      }
    },
    [performSignOut],
  );

  const broadcastActivity = useCallback((at: number) => {
    try {
      localStorage.setItem(ACTIVITY_STORAGE_KEY, JSON.stringify({ at, uid: uid || "" }));
    } catch {
      // Ignore storage errors
    }
    try {
      const ch = new BroadcastChannel(CHANNEL_NAME);
      ch.postMessage({ type: "activity", at, uid: uid || "" });
      ch.close();
    } catch {
      // Ignore BroadcastChannel errors
    }
  }, [uid]);

  useEffect(() => {
    const mountAt = Date.now();
    lastActiveRef.current = mountAt;
    lastServerSyncRef.current = mountAt;
    try {
      localStorage.removeItem(LOGOUT_STORAGE_KEY);
      localStorage.setItem(ACTIVITY_STORAGE_KEY, JSON.stringify({ at: mountAt, uid: uid || "" }));
    } catch {
      // Ignore storage errors
    }

    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = (e) => {
        const msg = e.data as { type?: string; at?: number; reason?: "timeout" | "manual" } | undefined;
        if (!msg) return;
        if (msg.type === "logout") {
          void performSignOut(msg.reason === "timeout" ? "timeout" : "manual");
        } else if (msg.type === "activity" && typeof msg.at === "number" && msg.at > lastActiveRef.current) {
          lastActiveRef.current = msg.at;
          if (warningOpenRef.current) {
            warningOpenRef.current = false;
            setWarningOpen(false);
            setModalError("");
          }
        }
      };
    } catch {
      // BroadcastChannel unavailable
    }

    const recordUserActivity = () => {
      if (loggedOutRef.current || warningOpenRef.current) return;
      const now = Date.now();
      if (now - lastActiveRef.current >= IDLE_TIMEOUT_MS) {
        void performSignOut("timeout");
        return;
      }
      // Coalesce high-frequency mousemove/scroll events
      if (now - lastActiveRef.current < 1000) return;
      lastActiveRef.current = now;
      broadcastActivity(now);
      if (now - lastServerSyncRef.current >= ACTIVITY_SYNC_THROTTLE_MS) {
        lastServerSyncRef.current = now;
        void syncServerActivity("activity");
      }
    };

    const checkElapsed = () => {
      if (loggedOutRef.current) return;
      const elapsed = Date.now() - lastActiveRef.current;
      if (elapsed >= IDLE_TIMEOUT_MS) {
        void performSignOut("timeout");
        return;
      }
      if (elapsed >= IDLE_WARNING_MS) {
        const remaining = Math.max(1, Math.ceil((IDLE_TIMEOUT_MS - elapsed) / 1000));
        setSecondsLeft(remaining);
        if (!warningOpenRef.current) {
          warningOpenRef.current = true;
          setWarningOpen(true);
        }
      } else if (warningOpenRef.current) {
        warningOpenRef.current = false;
        setWarningOpen(false);
      }
    };

    const onVisibilityOrWake = () => {
      if (document.visibilityState === "visible") {
        checkElapsed();
      }
    };

    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        try {
          if (localStorage.getItem(LOGOUT_STORAGE_KEY)) {
            window.location.replace("/login?reason=timeout");
            return;
          }
        } catch {
          // Ignore storage errors
        }
        checkElapsed();
        void syncServerActivity("activity");
      }
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key === LOGOUT_STORAGE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue) as { reason?: "timeout" | "manual" };
          void performSignOut(parsed.reason === "timeout" ? "timeout" : "manual");
        } catch {
          void performSignOut("timeout");
        }
      } else if (e.key === ACTIVITY_STORAGE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue) as { at?: number };
          if (typeof parsed.at === "number" && parsed.at > lastActiveRef.current) {
            lastActiveRef.current = parsed.at;
            if (warningOpenRef.current) {
              warningOpenRef.current = false;
              setWarningOpen(false);
              setModalError("");
            }
          }
        } catch {
          // Ignore parse error
        }
      }
    };

    const events = [
      "pointerdown",
      "mousedown",
      "mousemove",
      "keydown",
      "touchstart",
      "touchmove",
      "scroll",
      "input",
      "change",
    ] as const;

    for (const ev of events) {
      window.addEventListener(ev, recordUserActivity, { passive: true, capture: true });
    }
    document.addEventListener("visibilitychange", onVisibilityOrWake);
    window.addEventListener("focus", checkElapsed);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("storage", onStorage);

    const timer = window.setInterval(checkElapsed, 1000);

    return () => {
      window.clearInterval(timer);
      for (const ev of events) {
        window.removeEventListener(ev, recordUserActivity, true);
      }
      document.removeEventListener("visibilitychange", onVisibilityOrWake);
      window.removeEventListener("focus", checkElapsed);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("storage", onStorage);
      channel?.close();
    };
  }, [broadcastActivity, performSignOut, syncServerActivity, uid]);

  const handleStaySignedIn = async () => {
    setStayingBusy(true);
    setModalError("");
    const ok = await syncServerActivity("stay-signed-in");
    setStayingBusy(false);
    if (ok) {
      const now = Date.now();
      lastActiveRef.current = now;
      lastServerSyncRef.current = now;
      warningOpenRef.current = false;
      setWarningOpen(false);
      broadcastActivity(now);
    } else if (!loggedOutRef.current) {
      setModalError("Could not extend session. Signing out for your security.");
      await performSignOut("timeout");
    }
  };

  if (signingOut) {
    return (
      <div className="timeout-overlay" role="status" aria-live="polite">
        <div className="glass pane stack" style={{ maxWidth: 420 }}>
          <h2>Signing out</h2>
          <p className="hint">Securing your account and clearing cached session data…</p>
        </div>
      </div>
    );
  }

  if (!warningOpen) return null;

  return (
    <dialog
      open
      aria-modal="true"
      aria-labelledby="idle-warning-title"
      aria-describedby="idle-warning-desc"
      onCancel={(e) => e.preventDefault()}
    >
      <div className="pane stack">
        <h2 id="idle-warning-title">Are you still there?</h2>
        <p id="idle-warning-desc">
          For your security, you will be automatically signed out in 60 seconds
          due to inactivity.
        </p>
        <div className="idle-countdown" aria-live="polite">
          {secondsLeft}s remaining
        </div>
        {modalError && <p role="alert">{modalError}</p>}
        <div className="actions">
          <button
            type="button"
            className="primary"
            disabled={stayingBusy}
            onClick={handleStaySignedIn}
          >
            {stayingBusy ? "Verifying…" : "Stay Signed In"}
          </button>
          <button
            type="button"
            className="secondary"
            disabled={stayingBusy}
            onClick={() => void performSignOut("manual")}
          >
            Sign Out Now
          </button>
        </div>
      </div>
    </dialog>
  );
}
