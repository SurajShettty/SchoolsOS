/** Parse a SQLite UTC datetime ("YYYY-MM-DD HH:MM:SS"). */
export function parseDbDate(s: string): Date {
  return new Date(s.includes("T") ? s : s.replace(" ", "T") + "Z");
}

export function timeAgo(s: string): string {
  const d = parseDbDate(s);
  const sec = Math.round((Date.now() - d.getTime()) / 1000);
  if (sec < 60) return "just now";
  const min = Math.round(sec / 60);
  if (min < 60) return `${min}m`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr}h`;
  const day = Math.round(hr / 24);
  if (day < 7) return `${day}d`;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** Is this a time zone the runtime knows? */
export function validTimeZone(tz: string | null | undefined): string | undefined {
  if (!tz) return undefined;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz;
  } catch {
    return undefined;
  }
}

/** Date pieces for display, in `timeZone` (the post's) when given, else the runtime's. */
export function eventParts(s: string, timeZone?: string | null) {
  const d = parseDbDate(s);
  const tz = validTimeZone(timeZone);
  const f = (o: Intl.DateTimeFormatOptions) => d.toLocaleString("en-US", { ...o, timeZone: tz });
  return {
    month: f({ month: "short" }).toUpperCase(),
    day: Number(f({ day: "numeric" })),
    weekday: f({ weekday: "long" }),
    time: f({ hour: "numeric", minute: "2-digit" }),
    full: f({ weekday: "short", month: "short", day: "numeric" }),
  };
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

const AVATAR_COLORS = [
  "bg-rose-100 text-rose-700",
  "bg-amber-100 text-amber-800",
  "bg-emerald-100 text-emerald-700",
  "bg-sky-100 text-sky-700",
  "bg-indigo-100 text-indigo-700",
  "bg-violet-100 text-violet-700",
  "bg-teal-100 text-teal-700",
  "bg-orange-100 text-orange-700",
];

export function avatarColor(name: string): string {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length]!;
}

export const ROLE_LABEL = { ADMIN: "Admin", TEACHER: "Teacher", PARENT: "Parent" } as const;
