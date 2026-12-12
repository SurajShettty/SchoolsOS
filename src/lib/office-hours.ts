/** A teacher's office hours for messages, in the school's time zone. Shared by server and browser. */
export type OfficeHours = {
  /** 0 = Sunday … 6 = Saturday. */
  days: number[];
  /** "HH:MM", 24-hour. */
  start: string;
  end: string;
};

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
export const DEFAULT_OFFICE_HOURS: OfficeHours = { days: [1, 2, 3, 4, 5], start: "08:00", end: "16:00" };

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** Valid office hours from stored or submitted data, or null. */
export function parseOfficeHours(v: unknown): OfficeHours | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (!Array.isArray(o.days) || typeof o.start !== "string" || typeof o.end !== "string") return null;
  const days = [...new Set(o.days.map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort();
  if (!days.length || !TIME.test(o.start) || !TIME.test(o.end) || minutes(o.end) <= minutes(o.start)) return null;
  return { days, start: o.start, end: o.end };
}

/** "8:00 AM" */
export function clock(t: string): string {
  const h = Number(t.slice(0, 2));
  return `${h % 12 || 12}:${t.slice(3, 5)} ${h < 12 ? "AM" : "PM"}`;
}

/** "Mon–Fri", "Mon, Wed, Fri", "Every day" */
export function daysLabel(days: number[]): string {
  if (days.length === 7) return "Every day";
  const short = (d: number) => WEEKDAYS[d].slice(0, 3);
  const sorted = [...days].sort();
  const consecutive = sorted.length > 2 && sorted.every((d, i) => i === 0 || d === sorted[i - 1] + 1);
  return consecutive ? `${short(sorted[0])}–${short(sorted.at(-1)!)}` : sorted.map(short).join(", ");
}

/** "Mon–Fri, 8:00 AM – 4:00 PM" */
export const hoursLabel = (h: OfficeHours) => `${daysLabel(h.days)}, ${clock(h.start)} – ${clock(h.end)}`;

/** The weekday (0–6) and minutes past midnight of `at`, in `timeZone`. */
export function localNow(at: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const day = WEEKDAYS.findIndex((w) => w.startsWith(get("weekday")));
  return { day, mins: Number(get("hour")) * 60 + Number(get("minute")) };
}

export type OfficeStatus = { open: true } | { open: false; when: string };

/**
 * Whether it's within office hours now, and if not, when they next start:
 * "later today at 8:00 AM", "tomorrow at 8:00 AM", "on Monday at 8:00 AM".
 */
export function officeStatus(h: OfficeHours, timeZone: string, at = new Date()): OfficeStatus {
  const { day, mins } = localNow(at, timeZone);
  if (h.days.includes(day) && mins >= minutes(h.start) && mins < minutes(h.end)) return { open: true };
  for (let ahead = 0; ahead <= 7; ahead++) {
    const d = (day + ahead) % 7;
    if (!h.days.includes(d) || (ahead === 0 && mins >= minutes(h.start))) continue;
    const time = clock(h.start);
    return { open: false, when: ahead === 0 ? `later today at ${time}` : ahead === 1 ? `tomorrow at ${time}` : `on ${WEEKDAYS[d]} at ${time}` };
  }
  return { open: false, when: "soon" };
}
