/** Absence wording and date helpers, shared by server and client. */

export const ABSENCE_KINDS = [
  { key: "absent", label: "Away all day", short: "Absent" },
  { key: "late", label: "Arriving late", short: "Late" },
  { key: "early", label: "Leaving early", short: "Leaving early" },
] as const;
export type AbsenceKind = (typeof ABSENCE_KINDS)[number]["key"];

export const ABSENCE_REASONS = [
  { key: "sick", label: "Sick" },
  { key: "appointment", label: "Appointment" },
  { key: "family", label: "Family reasons" },
  { key: "other", label: "Other" },
] as const;
export type AbsenceReason = (typeof ABSENCE_REASONS)[number]["key"];

export const kindMeta = (k: AbsenceKind) => ABSENCE_KINDS.find((x) => x.key === k)!;
export const reasonLabel = (r: AbsenceReason) => ABSENCE_REASONS.find((x) => x.key === r)!.label;

/** Today's calendar date ("YYYY-MM-DD") in a time zone. */
export function dayIn(timeZone: string, at = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

/** A calendar date `n` days after `day`. */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Whole days from `a` to `b`. */
export const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);

export const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);
export const isTime = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

/** "today", "tomorrow", "yesterday", or "Mon, Dec 14". */
export function dayLabel(day: string, today: string): string {
  const diff = daysBetween(today, day);
  if (diff === 0) return "today";
  if (diff === 1) return "tomorrow";
  if (diff === -1) return "yesterday";
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });
}

/** "13:05" -> "1:05 PM" */
export function timeLabel(t: string): string {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** "Away today", "Away today and tomorrow", "Away Mon, Dec 14 to Wed, Dec 16", "Arriving late tomorrow at 10:30 AM". */
export function describeAbsence(
  a: { kind: AbsenceKind; startDate: string; endDate: string; atTime: string | null },
  today: string,
): string {
  const start = dayLabel(a.startDate, today);
  if (a.kind === "absent") {
    if (a.endDate === a.startDate) return `Away ${start}`;
    const end = dayLabel(a.endDate, today);
    return daysBetween(a.startDate, a.endDate) === 1 ? `Away ${start} and ${end}` : `Away ${start} to ${end}`;
  }
  const verb = a.kind === "late" ? "Arriving late" : "Leaving early";
  return `${verb} ${start}${a.atTime ? ` at ${timeLabel(a.atTime)}` : ""}`;
}

/** Reports can go this far back and ahead, and cover at most this many days. */
export const BACK_DAYS = 7;
export const AHEAD_DAYS = 60;
export const MAX_SPAN_DAYS = 30;
