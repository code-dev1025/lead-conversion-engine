/**
 * Simulated clinic calendar (simulation mode). In live mode, slots come from the
 * GHL calendar's free-slots endpoint instead (see ghl/client.ts).
 */
import { BUSINESS } from "./business";
import { store } from "./store";
import { DAY, fmtSlot, zonedParts, zonedTime, MIN, slotId } from "./time";
import type { SlotRef } from "./types";

export { slotId } from "./time";

/** Keep slots matching a stated preference ("afternoons", "morning"), if any match. */
export function filterByPreference(slots: SlotRef[], text: string): SlotRef[] {
  const t = text.toLowerCase();
  const want = /afternoon|after work|after lunch|evening|pm\b/.test(t) ? "pm" : /morning|\bam\b|early/.test(t) ? "am" : null;
  if (!want) return slots;
  const filtered = slots.filter((s) => (zonedParts(s.start).hour >= 12) === (want === "pm"));
  return filtered.length ? filtered : slots;
}

/** A spread of upcoming openings: mornings and afternoons over the next week. */
export function simSlots(now = Date.now(), count = 8, seed = ""): SlotRef[] {
  const offset = [...seed].reduce((a, c) => a + c.charCodeAt(0), 0) % 7;
  const taken = new Set(
    store.state.leads
      .map((l) => l.appointment)
      .filter((a) => a && a.status !== "cancelled")
      .map((a) => a!.start),
  );
  const times = [
    [9, 30],
    [10, 0],
    [11, 30],
    [13, 0],
    [14, 30],
    [16, 0],
    [17, 0],
  ];
  const out: SlotRef[] = [];
  for (let d = 1; d <= 12 && out.length < count; d++) {
    const p = zonedParts(now + d * DAY);
    if (!BUSINESS.hours.days.includes(p.weekday)) continue;
    // Two openings per day (one morning, one afternoon), varied by day and by lead so
    // concurrent demo leads aren't all offered the same times.
    const am = times[(d + offset) % 3];
    const pm = times[3 + ((d * 2 + offset) % 4)];
    for (const [h, m] of [am, pm]) {
      const start = zonedTime(p.year, p.month, p.day, h, m);
      if (taken.has(start)) continue;
      out.push({ id: slotId(start), start, end: start + BUSINESS.consultLengthMin * MIN, label: fmtSlot(start) });
      if (out.length >= count) break;
    }
  }
  return out;
}

/** Every open consultation time for the online booking page (next `days` days). */
export function bookableSlots(now = Date.now(), days = 14): SlotRef[] {
  const taken = new Set(
    store.state.leads
      .map((l) => l.appointment)
      .filter((a) => a && a.status !== "cancelled" && a.status !== "noshow")
      .map((a) => a!.start),
  );
  const times = [
    [9, 30],
    [10, 30],
    [11, 30],
    [13, 0],
    [14, 30],
    [15, 30],
    [17, 0],
  ];
  const out: SlotRef[] = [];
  for (let d = 0; d <= days; d++) {
    const p = zonedParts(now + d * DAY);
    if (!BUSINESS.hours.days.includes(p.weekday)) continue;
    for (const [h, m] of times) {
      const start = zonedTime(p.year, p.month, p.day, h, m);
      if (start < now + 2 * 60 * MIN || taken.has(start)) continue;
      out.push({ id: slotId(start), start, end: start + BUSINESS.consultLengthMin * MIN, label: fmtSlot(start) });
    }
  }
  return out;
}
