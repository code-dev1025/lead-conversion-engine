import { BUSINESS } from "./business";

const tz = BUSINESS.timezone;

export function fmtDay(ms: number): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric" }).format(ms);
}

export function fmtTime(ms: number): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(ms);
}

export function fmtSlot(ms: number): string {
  return `${fmtDay(ms)} at ${fmtTime(ms)}`;
}

/** Wall-clock parts of a timestamp in the business timezone. */
export function zonedParts(ms: number) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hourCycle: "h23",
  }).formatToParts(ms);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const weekdayIdx = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
  return {
    year: Number(get("year")),
    month: Number(get("month")),
    day: Number(get("day")),
    hour: Number(get("hour")),
    minute: Number(get("minute")),
    weekday: weekdayIdx,
  };
}

/** Offset (ms) between UTC and the business timezone at a given instant. */
function tzOffsetMs(ms: number): number {
  const p = zonedParts(ms);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  return asUtc - Math.floor(ms / 60000) * 60000;
}

/** Epoch ms for a wall-clock time in the business timezone. */
export function zonedTime(year: number, month: number, day: number, hour: number, minute = 0): number {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  return guess - tzOffsetMs(guess);
}

/** ISO-8601 string with the business timezone offset, e.g. 2026-12-17T14:30:00-07:00 (what GHL expects). */
export function isoWithOffset(ms: number): string {
  const p = zonedParts(ms);
  const offMin = Math.round(tzOffsetMs(ms) / 60000);
  const sign = offMin >= 0 ? "+" : "-";
  const abs = Math.abs(offMin);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}:00${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

/**
 * Stable slot id derived from the start time (e.g. "1217-1430"), so the same opening keeps
 * the same id across turns even as other slots get booked.
 */
export function slotId(start: number): string {
  const p = zonedParts(start);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(p.month)}${pad(p.day)}-${pad(p.hour)}${pad(p.minute)}`;
}

export function humanDelay(ms: number): string {
  const min = Math.round(ms / 60000);
  if (min < 60) return `+${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `+${h} h`;
  const d = Math.round(h / 24);
  return `+${d} day${d === 1 ? "" : "s"}`;
}

export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;
