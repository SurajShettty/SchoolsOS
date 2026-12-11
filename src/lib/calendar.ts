// Calendar export for events. Pure functions: used by the server (.ics route, emails) and the browser (Google link).

/** Events only have a start time, so calendar entries default to this length. */
export const DEFAULT_EVENT_MINUTES = 60;

export type CalendarEvent = {
  id: number;
  title: string;
  description: string;
  location: string | null;
  start: string; // ISO timestamp
  /** ISO timestamp; without it the entry lasts DEFAULT_EVENT_MINUTES. */
  end?: string;
  /** Calendar UID prefix, so different kinds of entry never collide. Default "event". */
  kind?: string;
  url: string; // link back to the post
  schoolName: string;
};

/** 2027-01-15T10:30:00.000Z -> 20270115T103000Z */
const utcStamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

function range(e: CalendarEvent) {
  const start = new Date(e.start);
  const end = e.end ? new Date(e.end) : new Date(start.getTime() + DEFAULT_EVENT_MINUTES * 60_000);
  return { start, end };
}

const describe = (e: CalendarEvent) => `${e.description}\n\nFrom ${e.schoolName} on SchoolsOS: ${e.url}`;

export function googleCalendarUrl(e: CalendarEvent): string {
  const { start, end } = range(e);
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: e.title,
    dates: `${utcStamp(start)}/${utcStamp(end)}`,
    details: describe(e).slice(0, 1500), // keep the URL a sane length
  });
  if (e.location) params.set("location", e.location);
  return `https://calendar.google.com/calendar/render?${params}`;
}

/** Escape TEXT values (RFC 5545 §3.3.11). */
const icsText = (s: string) =>
  s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** Fold lines longer than 75 octets (RFC 5545 §3.1), without splitting a UTF-8 character. */
function fold(line: string): string {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let current = "";
  let bytes = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    const limit = parts.length === 0 ? 75 : 74; // continuation lines start with a space
    if (bytes + n > limit) {
      parts.push(current);
      current = "";
      bytes = 0;
    }
    current += ch;
    bytes += n;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

export function buildIcs(e: CalendarEvent, host: string): string {
  const { start, end } = range(e);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//SchoolsOS//Events//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${e.kind ?? "event"}-${e.id}@${host}`,
    `DTSTAMP:${utcStamp(new Date())}`,
    `DTSTART:${utcStamp(start)}`,
    `DTEND:${utcStamp(end)}`,
    `SUMMARY:${icsText(e.title)}`,
    `DESCRIPTION:${icsText(describe(e))}`,
    ...(e.location ? [`LOCATION:${icsText(e.location)}`] : []),
    `URL:${e.url}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}

/** A safe file name for the download. */
export const icsFileName = (title: string) =>
  (title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "event") + ".ics";
