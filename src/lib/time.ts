// Wall-clock time in a given IANA zone. Plain functions, usable anywhere.

/** Offset of `timeZone` from UTC at instant `ms`, in milliseconds. */
export function zoneOffset(ms: number, timeZone: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone, hourCycle: "h23",
      year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
    }).formatToParts(ms).map((p) => [p.type, Number(p.value)]),
  );
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) - Math.floor(ms / 1000) * 1000;
}

/**
 * Reads a datetime-local value ("2026-12-14T10:30") as wall-clock time in the
 * poster's IANA time zone, daylight saving included. Falls back to the
 * server's zone when the browser didn't send a valid one.
 */
export function parseLocalDateTime(value: string, timeZone: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!m) return null;
  const [, y, mo, d, h, mi] = m.map(Number);
  const wall = Date.UTC(y, mo - 1, d, h, mi);
  try {
    let t = wall - zoneOffset(wall, timeZone);
    t = wall - zoneOffset(t, timeZone); // second pass settles DST edges
    return new Date(t);
  } catch {
    const local = new Date(y, mo - 1, d, h, mi);
    return isNaN(local.getTime()) ? null : local;
  }
}
