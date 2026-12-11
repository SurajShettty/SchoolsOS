/** Meeting wording and limits, shared by server and client. */

export const SLOT_LENGTHS = [5, 10, 15, 20, 30, 45, 60] as const;
export const MAX_SLOTS = 200;
export const MAX_DAYS_AHEAD = 90;

const fmt = (iso: string, tz: string, o: Intl.DateTimeFormatOptions) => new Date(iso).toLocaleString("en-US", { ...o, timeZone: tz });

/** "4:20 PM" */
export const timeOf = (iso: string, tz: string) => fmt(iso, tz, { hour: "numeric", minute: "2-digit" });

/** "Tue, Dec 15" */
export const dayOf = (iso: string, tz: string) => fmt(iso, tz, { weekday: "short", month: "short", day: "numeric" });

/** "Tuesday, December 15" */
export const longDayOf = (iso: string, tz: string) => fmt(iso, tz, { weekday: "long", month: "long", day: "numeric" });

/** "Tue, Dec 15, 4:20 – 4:30 PM" */
export function slotLabel(startIso: string, endIso: string, tz: string): string {
  return `${dayOf(startIso, tz)}, ${timeOf(startIso, tz).replace(/ (AM|PM)$/, (m) => (timeOf(endIso, tz).endsWith(m.trim()) ? "" : m))} – ${timeOf(endIso, tz)}`;
}

/** "Tue, Dec 15" or "Tue, Dec 15 – Wed, Dec 16" */
export function spanLabel(firstIso: string | null, lastIso: string | null, tz: string): string {
  if (!firstIso || !lastIso) return "No slots";
  const a = dayOf(firstIso, tz);
  const b = dayOf(lastIso, tz);
  return a === b ? a : `${a} – ${b}`;
}

/** Group items by their calendar day in `tz`, keeping order. */
export function byDay<T>(items: T[], startOf: (t: T) => string, tz: string): { day: string; items: T[] }[] {
  const out: { day: string; items: T[] }[] = [];
  for (const it of items) {
    const day = longDayOf(startOf(it), tz);
    const last = out[out.length - 1];
    if (last?.day === day) last.items.push(it);
    else out.push({ day, items: [it] });
  }
  return out;
}
