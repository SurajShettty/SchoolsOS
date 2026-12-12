import "server-only";
import { sql } from "./db";
import type { CurrentUser } from "./auth";
import { localNow } from "./office-hours";
import type { Period } from "./timetable-meta";

const plain = <T,>(rows: readonly T[]): T[] => Array.from(rows);

const SELECT = sql`
  select tp.id, tp.class_id as "classId", c.name as "className", tp.day,
         to_char(tp.starts_at, 'HH24:MI') as start, to_char(tp.ends_at, 'HH24:MI') as end,
         tp.subject, tp.teacher_id as "teacherId", u.name as "teacherName", tp.room
  from timetable_periods tp
  join classes c on c.id = tp.class_id
  left join users u on u.id = tp.teacher_id`;

export async function classTimetable(schoolId: number, classId: number): Promise<Period[]> {
  return plain(await sql<Period[]>`${SELECT} where tp.school_id = ${schoolId} and tp.class_id = ${classId} order by tp.day, tp.starts_at`);
}

export async function teacherTimetable(schoolId: number, teacherId: number): Promise<Period[]> {
  return plain(await sql<Period[]>`${SELECT} where tp.school_id = ${schoolId} and tp.teacher_id = ${teacherId} order by tp.day, tp.starts_at`);
}

export type StaffRow = { id: number; name: string; role: "ADMIN" | "TEACHER" };

/** People who can be given periods: teachers, and admins (some teach too). */
export async function timetableStaff(schoolId: number): Promise<StaffRow[]> {
  return plain(await sql<StaffRow[]>`
    select id, name, role from users where school_id = ${schoolId} and role in ('TEACHER','ADMIN') order by name`);
}

/** A parent's children who are in a class, with that class. */
export async function childrenWithClass(parentId: number) {
  return plain(await sql<{ id: number; name: string; classId: number; className: string }[]>`
    select s.id, s.name, c.id as "classId", c.name as "className" from parent_students ps
    join students s on s.id = ps.student_id
    join classes c on c.id = s.class_id
    where ps.parent_id = ${parentId} order by s.name`);
}

/** Weekday (0–6) and minutes past midnight now, at the school. */
export const schoolNow = (user: Pick<CurrentUser, "schoolTimeZone">) => localNow(new Date(), user.schoolTimeZone);

/** The holiday the school is closed for today, if any. */
export async function holidayToday(user: Pick<CurrentUser, "schoolId" | "schoolTimeZone">): Promise<string | null> {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: user.schoolTimeZone });
  const [h] = await sql<{ name: string }[]>`
    select name from holidays where school_id = ${user.schoolId} and ${today}::date between starts_on and ends_on
    order by starts_on limit 1`;
  return h?.name ?? null;
}

/** Classes whose timetable this person may change: admins every class (null), teachers the classes they teach. */
export async function editableClassIds(user: Pick<CurrentUser, "id" | "role">): Promise<number[] | null> {
  if (user.role === "ADMIN") return null;
  if (user.role !== "TEACHER") return [];
  return (await sql<{ id: number }[]>`select class_id as id from teacher_classes where teacher_id = ${user.id}`).map((r) => r.id);
}

export async function canEditTimetable(user: Pick<CurrentUser, "id" | "role" | "schoolId">, classId: number): Promise<boolean> {
  const [c] = await sql`select 1 from classes where id = ${classId} and school_id = ${user.schoolId}`;
  if (!c) return false;
  const ids = await editableClassIds(user);
  return ids === null || ids.includes(classId);
}
