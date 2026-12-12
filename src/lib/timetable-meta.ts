/** Timetable types and helpers shared by the server and the browser. */
import { clock, WEEKDAYS } from "./office-hours";

export type Period = {
  id: number;
  classId: number;
  className: string;
  /** 0 = Sunday … 6 = Saturday. */
  day: number;
  /** "HH:MM", 24-hour, school time. */
  start: string;
  end: string;
  subject: string;
  teacherId: number | null;
  teacherName: string | null;
  room: string | null;
};

/** The week starts on Monday; Sunday comes last. */
export const WEEK = [1, 2, 3, 4, 5, 6, 0] as const;
export const dayName = (d: number) => WEEKDAYS[d];
export const dayShort = (d: number) => WEEKDAYS[d].slice(0, 3);

export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
export const minutesOf = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** "9:15 AM – 10:00 AM" */
export const periodTime = (p: Pick<Period, "start" | "end">) => `${clock(p.start)} – ${clock(p.end)}`;

/** Monday to Friday always; Saturday and Sunday only when something is on them. */
export function shownDays(periods: Pick<Period, "day">[]): number[] {
  const used = new Set(periods.map((p) => p.day));
  return WEEK.filter((d) => (d >= 1 && d <= 5) || used.has(d));
}

/** Breaks and lunch get a quieter look. */
export const isBreak = (subject: string) => /^(short |long |morning |afternoon )?(break|recess|lunch|snack|assembly)( break)?$/i.test(subject.trim());

/** A period as remembered for change notices. */
export type SnapPeriod = Pick<Period, "day" | "start" | "end" | "subject" | "teacherId" | "teacherName" | "room">;

const weekPos = (d: number) => (d === 0 ? 7 : d);
const at = (p: SnapPeriod) => `${dayName(p.day)} ${clock(p.start)}`;
const same = (a: SnapPeriod, b: SnapPeriod) =>
  a.day === b.day && a.start === b.start && a.end === b.end && a.subject === b.subject && a.teacherId === b.teacherId && (a.room ?? null) === (b.room ?? null);

/**
 * What changed between two versions of a class's week, as short lines in week order:
 * "Monday 10:20 AM: Science → Art", "Friday 1:15 PM: Music (new)", "Tuesday 9:15 AM: Maths removed".
 */
export function describeChanges(before: SnapPeriod[], after: SnapPeriod[]): string[] {
  const gone = before.filter((b) => !after.some((a) => same(a, b)));
  const added = after.filter((a) => !before.some((b) => same(a, b)));
  const out: { day: number; start: string; text: string }[] = [];
  for (const a of added) {
    // Same slot as something that went: describe it as a change.
    const i = gone.findIndex((b) => b.day === a.day && b.start === a.start);
    if (i >= 0) {
      const b = gone.splice(i, 1)[0]!;
      const bits: string[] = [];
      if (a.subject !== b.subject) bits.push(`${b.subject} → ${a.subject}`);
      else bits.push(a.subject);
      if (a.end !== b.end) bits.push(`now until ${clock(a.end)}`);
      if (a.teacherId !== b.teacherId) bits.push(a.teacherName ? `with ${a.teacherName}` : "no teacher");
      if ((a.room ?? null) !== (b.room ?? null)) bits.push(a.room ? `in ${a.room}` : "no room");
      out.push({ day: a.day, start: a.start, text: `${at(a)}: ${bits.join(", ")}` });
    } else {
      out.push({ day: a.day, start: a.start, text: `${at(a)}: ${a.subject} (new${a.teacherName ? `, with ${a.teacherName}` : ""})` });
    }
  }
  for (const b of gone) out.push({ day: b.day, start: b.start, text: `${at(b)}: ${b.subject} removed` });
  return out.sort((x, y) => weekPos(x.day) - weekPos(y.day) || x.start.localeCompare(y.start)).map((o) => o.text);
}

/** Changes are announced this long after the last one, so a burst of edits sends one message. */
export const NOTICE_DELAY_MINUTES = 10;
