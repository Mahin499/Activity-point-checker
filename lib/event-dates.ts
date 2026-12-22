import type { Opportunity } from "./model";

export function midnightIST(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return NaN;
  const date = new Date(day);
  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== day
  )
    return NaN;
  return Date.parse(day + "T00:00:00+05:30");
}

export function deadlineInstant(value: string) {
  if (!value) return Infinity;
  const day = midnightIST(value.slice(0, 10));
  if (!Number.isFinite(day)) return NaN;
  // A date without a time includes that whole calendar day in India.
  if (value.length === 10) return day + 86400000;
  if (
    !/^[\d-]{10}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-]\d\d:\d\d)?$/.test(
      value,
    )
  )
    return NaN;
  return Date.parse(
    value + (/(?:Z|[+-]\d\d:\d\d)$/.test(value) ? "" : "+05:30"),
  );
}

export function listingExpiry(start: string, deadline = "") {
  return Math.min(midnightIST(start), deadlineInstant(deadline));
}

export function activeEvent(event: Opportunity, now = Date.now()) {
  return (
    !event.expired &&
    event.assessmentStatus !== "RED" &&
    now < listingExpiry(event.start, event.deadline)
  );
}

export function istTime(ms: number) {
  return (
    new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(ms) + " IST"
  );
}

export function deadlineLabel(value: string) {
  return value.length === 10 ? value : istTime(deadlineInstant(value));
}
