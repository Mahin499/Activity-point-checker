import { useEffect, useState } from "react";
import { istTime } from "@/lib/event-dates";

export function useEventClock() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function tick() {
      clearTimeout(timer);
      setNow(Date.now());
      timer = setTimeout(tick, 60000 - (Date.now() % 60000));
    }
    tick();
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  return now;
}

export function EventExpiry({ cutoff, now }: { cutoff: number; now: number }) {
  const minutes = Math.ceil((cutoff - now) / 60000);
  if (!Number.isFinite(minutes)) return null;
  const left =
    minutes >= 1440
      ? Math.floor(minutes / 1440) +
        "d " +
        Math.floor((minutes % 1440) / 60) +
        "h"
      : minutes >= 60
        ? Math.floor(minutes / 60) + "h " + (minutes % 60) + "m"
        : minutes + "m";
  return (
    <p className="hint">
      PointUp listing expiry · {istTime(cutoff)} ·{" "}
      {minutes > 0 ? left + " left" : "Expired"}
    </p>
  );
}

export function Registration({
  link,
  cutoff,
  now,
}: {
  link: string;
  cutoff: number;
  now: number;
}) {
  if (cutoff <= now)
    return (
      <button disabled className="secondary">
        Registration closed
      </button>
    );
  if (!link) return <p className="hint">Registration link unavailable</p>;
  return (
    <a
      className="primary"
      target="_blank"
      rel="noopener noreferrer"
      referrerPolicy="no-referrer"
      href={link}
      onClick={(e) => {
        if (Date.now() >= cutoff) e.preventDefault();
      }}
    >
      Register Now ↗
    </a>
  );
}
