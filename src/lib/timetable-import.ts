import "server-only";
import type postgres from "postgres";
import { sql } from "./db";
import { parseCsv } from "./csv-import";
import { clock } from "./office-hours";
import { dayName, dayShort, minutesOf } from "./timetable-meta";
import { noteChange } from "./timetable-notify";

/**
 * Timetable from a spreadsheet: one row per period, with the days it's on ("Mon-Fri", "Tue; Thu").
 * Nothing is written unless every row is usable, so a half-imported week never reaches parents.
 */

export const MAX_TT_ROWS = 1000;
const MAX_PER_DAY = 20;
export type ImportMode = "replace" | "add";

type Db = postgres.Sql | postgres.TransactionSql;

export type TTRow = { line: number; cells: string[]; status: "ok" | "error"; note: string };
export type TTClassSummary = { id: number; name: string; periods: number; replacing: number };
export type TTPlan = { mode: ImportMode; rows: TTRow[]; errorCount: number; classes: TTClassSummary[]; periods: number };

const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, "");
const HEADERS: Record<string, string[]> = {
  class: ["class", "classname", "grade", "section", "classsection"],
  day: ["day", "days", "weekday", "weekdays"],
  start: ["start", "starts", "starttime", "from", "begins", "time"],
  end: ["end", "ends", "endtime", "to", "finishes", "until"],
  subject: ["subject", "period", "lesson", "activity", "name"],
  teacher: ["teacher", "teachername", "teacheremail", "staff"],
  room: ["room", "location", "venue", "classroom", "where"],
};
const REQUIRED = ["class", "day", "start", "end", "subject"];

const DAY_WORDS: Record<string, number> = {
  sunday: 0, sun: 0, su: 0,
  monday: 1, mon: 1, mo: 1,
  tuesday: 2, tue: 2, tues: 2, tu: 2,
  wednesday: 3, wed: 3, weds: 3, we: 3,
  thursday: 4, thu: 4, thur: 4, thurs: 4, th: 4,
  friday: 5, fri: 5, fr: 5,
  saturday: 6, sat: 6, sa: 6,
};
const weekPos = (d: number) => (d === 0 ? 7 : d);

/** "Mon-Fri", "Monday to Friday", "Tue; Thu", "Mon, Wed & Fri", "weekdays". Null if unreadable. */
export function parseDays(raw: string): number[] | null {
  const s = raw.trim().toLowerCase().replace(/\./g, "");
  if (!s) return null;
  if (s === "weekdays" || s === "every weekday" || s === "school days") return [1, 2, 3, 4, 5];
  const out = new Set<number>();
  for (const part of s.split(/\s*(?:[;,/&+]|\band\b)\s*/).filter(Boolean)) {
    const range = part.split(/\s*(?:-|–|—|\bto\b|\bthrough\b|\bthru\b)\s*/).filter(Boolean);
    if (range.length === 1) {
      const d = DAY_WORDS[range[0]!];
      if (d === undefined) return null;
      out.add(d);
    } else if (range.length === 2) {
      const a = DAY_WORDS[range[0]!];
      const b = DAY_WORDS[range[1]!];
      if (a === undefined || b === undefined) return null;
      // Ranges run in week order (Monday first), e.g. Mon-Fri, Thu-Sat.
      const [from, to] = [weekPos(a), weekPos(b)];
      if (to < from) return null;
      for (let p = from; p <= to; p++) out.add(p % 7);
    } else return null;
  }
  return [...out].sort((x, y) => weekPos(x) - weekPos(y));
}

/** "8:30", "08:30", "8.30", "8:30 AM", "1:15pm", "13:15", "9 am". Returns "HH:MM", or null. */
export function parseTime(raw: string): string | null {
  const m = raw.trim().toLowerCase().replace(/\s+/g, " ").match(/^(\d{1,2})(?:[:.](\d{2}))?(?::\d{2})?\s*(am|pm|a\.m\.|p\.m\.|a|p)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  const ap = m[3]?.[0];
  if (min > 59) return null;
  if (ap) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (ap === "p" ? 12 : 0);
  } else if (h > 23 || !m[2]) {
    // A bare "9" is ambiguous; ask for "9:00" or "9 AM".
    return null;
  }
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

const tidy = (s: string) => s.trim().replace(/\s+/g, " ");
const daysLabel = (days: number[]) => {
  const pos = days.map(weekPos);
  const run = days.length > 2 && pos.every((p, i) => i === 0 || p === pos[i - 1]! + 1);
  return run ? `${dayShort(days[0]!)}–${dayShort(days.at(-1)!)}` : days.map(dayShort).join(", ");
};

type Wanted = { line: number; classId: number; day: number; start: string; end: string; subject: string; teacherId: number | null; teacherName: string | null; room: string | null };

/**
 * Check the file against the school: classes, teachers, this person's rights, and clashes
 * (within the file, and with periods it doesn't replace). `allowed`: classes this person may change (null: all).
 */
async function plan(db: Db, schoolId: number, allowed: number[] | null, mode: ImportMode, text: string) {
  const all = parseCsv(text);
  if (all.length < 2) return { error: "The file needs a header row and at least one period." } as const;
  if (all.length - 1 > MAX_TT_ROWS) return { error: `That's more than ${MAX_TT_ROWS} rows. Split it into smaller files.` } as const;
  const header = all[0]!.map(norm);
  const col: Record<string, number> = {};
  for (const [key, names] of Object.entries(HEADERS)) {
    const i = header.findIndex((h) => names.includes(h));
    if (i >= 0) col[key] = i;
  }
  const missing = REQUIRED.filter((k) => col[k] === undefined);
  if (missing.length) {
    return { error: `Missing ${missing.length === 1 ? "a column" : "columns"}: ${missing.join(", ")}. The first row should name the columns (class, day, start, end, subject, teacher, room).` } as const;
  }

  const classes = await db<{ id: number; name: string }[]>`select id, name from classes where school_id = ${schoolId}`;
  const staff = await db<{ id: number; name: string; email: string }[]>`
    select id, name, email from users where school_id = ${schoolId} and role in ('TEACHER','ADMIN')`;
  const classByName = new Map(classes.map((c) => [c.name.trim().toLowerCase(), c]));
  const allowedNames = allowed === null ? null : classes.filter((c) => allowed.includes(c.id)).map((c) => c.name);

  const rows: TTRow[] = [];
  const wanted: Wanted[] = [];
  for (let i = 1; i < all.length; i++) {
    const cells = all[i]!;
    const cell = (k: string) => (col[k] === undefined ? "" : tidy(cells[col[k]!] ?? ""));
    const line = i + 1;
    const fail = (note: string) => rows.push({ line, cells, status: "error", note });

    const cls = classByName.get(cell("class").toLowerCase());
    if (!cell("class")) { fail("No class."); continue; }
    if (!cls) { fail(`There's no class called "${cell("class")}". Add it on the Classes page first, or fix the spelling.`); continue; }
    if (allowed !== null && !allowed.includes(cls.id)) {
      fail(`You can only change the timetable of ${allowedNames!.length ? allowedNames!.join(", ") : "classes you teach"}.`);
      continue;
    }
    const days = parseDays(cell("day"));
    if (!days || !days.length) { fail(`Can't read the day "${cell("day")}". Use names like Monday, Mon, Mon-Fri or Tue; Thu.`); continue; }
    const start = parseTime(cell("start"));
    const end = parseTime(cell("end"));
    if (!start) { fail(`Can't read the start time "${cell("start")}". Use 8:30, 08:30 or 8:30 AM.`); continue; }
    if (!end) { fail(`Can't read the end time "${cell("end")}". Use 9:15, 09:15 or 9:15 AM.`); continue; }
    if (minutesOf(end) <= minutesOf(start)) { fail("It has to end after it starts."); continue; }
    const subject = cell("subject");
    if (!subject) { fail("No subject (use a name like Break or Lunch for breaks)."); continue; }
    if (subject.length > 60) { fail("Keep the subject under 60 characters."); continue; }
    const room = cell("room") || null;
    if (room && room.length > 40) { fail("Keep the room under 40 characters."); continue; }

    let teacher: { id: number; name: string } | null = null;
    const t = cell("teacher");
    if (t) {
      const key = t.toLowerCase();
      const byEmail = staff.filter((s) => s.email.toLowerCase() === key);
      const byName = staff.filter((s) => s.name.trim().toLowerCase() === key);
      const found = byEmail.length ? byEmail : byName;
      if (found.length === 0) { fail(`No teacher called "${t}". Use their name as it appears in SchoolsOS, or their email.`); continue; }
      if (found.length > 1) { fail(`More than one teacher is called "${t}". Use their email instead.`); continue; }
      teacher = found[0]!;
    }
    rows.push({
      line, cells, status: "ok",
      note: `${cls.name} · ${daysLabel(days)} ${clock(start)} – ${clock(end)} · ${subject}${teacher ? ` · ${teacher.name}` : ""}${room ? ` · ${room}` : ""}`,
    });
    for (const day of days) {
      wanted.push({ line, classId: cls.id, day, start, end, subject, teacherId: teacher?.id ?? null, teacherName: teacher?.name ?? null, room });
    }
  }

  // Clashes. Periods kept: everything, or (replacing) everything outside the classes in the file.
  const fileClasses = [...new Set(wanted.map((w) => w.classId))];
  const kept = await db<{ classId: number; className: string; day: number; start: string; end: string; subject: string; teacherId: number | null; teacherName: string | null }[]>`
    select tp.class_id as "classId", c.name as "className", tp.day, to_char(tp.starts_at, 'HH24:MI') as start, to_char(tp.ends_at, 'HH24:MI') as end,
           tp.subject, tp.teacher_id as "teacherId", u.name as "teacherName"
    from timetable_periods tp join classes c on c.id = tp.class_id left join users u on u.id = tp.teacher_id
    where tp.school_id = ${schoolId} ${mode === "replace" ? db`and not (tp.class_id = any(${fileClasses}::int[]))` : db``}`;
  const nameOf = new Map(classes.map((c) => [c.id, c.name]));
  const overlaps = (a: { day: number; start: string; end: string }, b: { day: number; start: string; end: string }) =>
    a.day === b.day && a.start < b.end && b.start < a.end;
  const bad = new Map<number, string>();
  for (let i = 0; i < wanted.length; i++) {
    const w = wanted[i]!;
    if (bad.has(w.line)) continue;
    const when = `${dayName(w.day)} ${clock(w.start)}`;
    const k = kept.find((p) => p.classId === w.classId && overlaps(p, w));
    if (k) { bad.set(w.line, `${nameOf.get(w.classId)} already has ${k.subject} on ${dayName(k.day)}, ${clock(k.start)} – ${clock(k.end)}.`); continue; }
    const earlier = wanted.slice(0, i).find((p) => p.classId === w.classId && overlaps(p, w) && p.line !== w.line);
    if (earlier) { bad.set(w.line, `Overlaps row ${earlier.line} (${earlier.subject}) on ${dayName(w.day)}.`); continue; }
    if (w.teacherId) {
      const kt = kept.find((p) => p.teacherId === w.teacherId && overlaps(p, w));
      if (kt) { bad.set(w.line, `${w.teacherName} is teaching ${kt.className} then (${dayName(kt.day)}, ${clock(kt.start)} – ${clock(kt.end)}).`); continue; }
      const et = wanted.slice(0, i).find((p) => p.teacherId === w.teacherId && p.classId !== w.classId && overlaps(p, w));
      if (et) { bad.set(w.line, `${w.teacherName} is also in ${nameOf.get(et.classId)} then (row ${et.line}, ${when}).`); continue; }
    }
    const count = wanted.filter((p) => p.classId === w.classId && p.day === w.day).length + kept.filter((p) => p.classId === w.classId && p.day === w.day).length;
    if (count > MAX_PER_DAY) bad.set(w.line, `${nameOf.get(w.classId)} would have more than ${MAX_PER_DAY} periods on ${dayName(w.day)}.`);
  }
  for (const r of rows) {
    const why = bad.get(r.line);
    if (why && r.status === "ok") Object.assign(r, { status: "error", note: why });
  }

  const okLines = new Set(rows.filter((r) => r.status === "ok").map((r) => r.line));
  const good = wanted.filter((w) => okLines.has(w.line));
  const replacingCounts = fileClasses.length
    ? await db<{ classId: number; n: number }[]>`
        select class_id as "classId", count(*)::int as n from timetable_periods where class_id = any(${fileClasses}::int[]) group by class_id`
    : [];
  const summary: TTClassSummary[] = fileClasses
    .map((id) => ({
      id, name: nameOf.get(id)!,
      periods: good.filter((w) => w.classId === id).length,
      replacing: mode === "replace" ? (replacingCounts.find((r) => r.classId === id)?.n ?? 0) : 0,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const errorCount = rows.filter((r) => r.status === "error").length;
  return { plan: { mode, rows, errorCount, classes: summary, periods: good.length } satisfies TTPlan, good, fileClasses };
}

export async function previewTimetableImport(schoolId: number, allowed: number[] | null, mode: ImportMode, text: string) {
  const res = await plan(sql, schoolId, allowed, mode, text);
  return "error" in res ? { error: res.error! } : { plan: res.plan };
}

/** Check again and write, all or nothing. */
export async function runTimetableImport(schoolId: number, userId: number, allowed: number[] | null, mode: ImportMode, text: string) {
  return sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext('timetable'), ${schoolId})`;
    const res = await plan(tx, schoolId, allowed, mode, text);
    if ("error" in res) return { error: res.error! };
    if (res.plan.errorCount) return { error: "Some rows have problems. Fix them and upload the file again.", plan: res.plan };
    if (!res.good.length) return { error: "There are no periods to import." };
    for (const classId of res.fileClasses) {
      await noteChange(tx, schoolId, classId, userId);
      if (mode === "replace") await tx`delete from timetable_periods where class_id = ${classId}`;
    }
    await tx`insert into timetable_periods ${tx(res.good.map((w) => ({
      school_id: schoolId, class_id: w.classId, day: w.day, starts_at: w.start, ends_at: w.end,
      subject: w.subject, teacher_id: w.teacherId, room: w.room,
    })))}`;
    return { plan: res.plan };
  });
}
