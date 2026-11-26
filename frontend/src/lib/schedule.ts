import type { Frequency } from "@/lib/api";

/**
 * The service stores reminder times without a timezone; we treat them as the
 * user's local wall-clock time. Parse "YYYY-MM-DDTHH:mm[:ss]" as local time.
 */
export function parseLocal(value: string): Date {
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return new Date(value);
  return new Date(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +(m[6] ?? 0));
}

/** Format a Date as local "YYYY-MM-DDTHH:mm" (for datetime-local inputs and the API). */
export function toLocalInput(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Monthly step that clamps to the month's last day (Jan 31 -> Feb 28). */
function addMonths(base: Date, months: number, day: number): Date {
  const d = new Date(base.getFullYear(), base.getMonth() + months, 1, base.getHours(), base.getMinutes());
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return d;
}

/** The first occurrence at or after `from`. ONCE returns its time even when past. */
export function nextOccurrence(start: Date, frequency: Frequency, from: Date = new Date()): Date {
  if (frequency === "ONCE" || start >= from) return start;
  if (frequency === "DAILY" || frequency === "WEEKLY") {
    const stepDays = frequency === "DAILY" ? 1 : 7;
    const stepMs = stepDays * 86_400_000;
    const n = Math.ceil((from.getTime() - start.getTime()) / stepMs);
    const d = new Date(start);
    d.setDate(d.getDate() + n * stepDays); // setDate keeps wall-clock time across DST
    if (d < from) d.setDate(d.getDate() + stepDays);
    return d;
  }
  const day = start.getDate();
  let months = (from.getFullYear() - start.getFullYear()) * 12 + (from.getMonth() - start.getMonth());
  let d = addMonths(start, months, day);
  while (d < from) d = addMonths(start, ++months, day);
  return d;
}

/** The most recent occurrence at or before `at`, or null if none yet. */
export function lastOccurrence(start: Date, frequency: Frequency, at: Date = new Date()): Date | null {
  if (start > at) return null;
  if (frequency === "ONCE") return start;
  const next = nextOccurrence(start, frequency, at);
  if (next.getTime() === at.getTime()) return next;
  if (frequency === "DAILY" || frequency === "WEEKLY") {
    const d = new Date(next);
    d.setDate(d.getDate() - (frequency === "DAILY" ? 1 : 7));
    return d;
  }
  const months = (next.getFullYear() - start.getFullYear()) * 12 + (next.getMonth() - start.getMonth());
  return addMonths(start, months - 1, start.getDate());
}

export const frequencyLabel: Record<Frequency, string> = {
  ONCE: "One time",
  DAILY: "Every day",
  WEEKLY: "Every week",
  MONTHLY: "Every month",
};

export function formatWhen(d: Date, now: Date = new Date()): string {
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const startOfDay = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((startOfDay(d) - startOfDay(now)) / 86_400_000);
  if (diff === 0) return `Today, ${time}`;
  if (diff === 1) return `Tomorrow, ${time}`;
  if (diff === -1) return `Yesterday, ${time}`;
  return `${d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })}, ${time}`;
}

/** Marking a dose as taken up to this long before its time still counts for that dose. */
export const EARLY_TAKE_WINDOW_MS = 3 * 60 * 60 * 1000;

export type DoseStatus = { status: "taken" | "due" | "upcoming"; currentDose: Date; next: Date };

/**
 * The service keeps one `isTaken` flag per reminder. For repeating reminders we
 * treat it as "taken for the current dose" when it was set (updated_at) no earlier
 * than 3 hours before that dose; a newer dose time makes the reminder due again.
 */
export function doseStatus(
  r: { reminder_time: string; frequency: Frequency; isTaken: boolean; updated_at: string | null; created_at: string },
  now: Date = new Date(),
): DoseStatus {
  const start = parseLocal(r.reminder_time);
  const next = nextOccurrence(start, r.frequency, now);
  const last = lastOccurrence(start, r.frequency, now);
  const currentDose = last ?? next;
  const takenAt = new Date(r.updated_at ?? r.created_at);
  const taken = r.isTaken && takenAt.getTime() >= currentDose.getTime() - EARLY_TAKE_WINDOW_MS;
  if (taken) return { status: "taken", currentDose, next: r.frequency === "ONCE" ? start : nextOccurrence(start, r.frequency, new Date(now.getTime() + 1)) };
  if (currentDose <= now) return { status: "due", currentDose, next };
  return { status: "upcoming", currentDose, next };
}
