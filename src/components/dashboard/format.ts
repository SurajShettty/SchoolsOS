/** "2026-12-08" -> "8 Dec" (a calendar date: no time zone shift). */
export function shortDate(d: string, weekday = false) {
  return new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", {
    timeZone: "UTC", day: "numeric", month: "short", ...(weekday ? { weekday: "short" } : {}),
  });
}
