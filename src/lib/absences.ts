import "server-only";
import { sql } from "./db";
import type { CurrentUser } from "./auth";
import { addDays, dayIn, type AbsenceKind, type AbsenceReason } from "./absence-meta";

export type AbsenceView = {
  id: number;
  studentId: number;
  studentName: string;
  classId: number | null;
  className: string | null;
  kind: AbsenceKind;
  startDate: string;
  endDate: string;
  atTime: string | null;
  reason: AbsenceReason;
  note: string | null;
  reportedBy: string | null;
  reportedByMe: boolean;
  reportedAt: string;
  seenBy: string | null;
  seenAt: string | null;
};


/**
 * Students whose absences this user may see: a parent's own children, a teacher's classes,
 * or (admins) the whole school. Expects students aliased as "s". A fresh fragment each call.
 */
function visibleStudents(user: CurrentUser) {
  if (user.role === "ADMIN") return sql`s.school_id = ${user.schoolId}`;
  if (user.role === "TEACHER") {
    return sql`s.school_id = ${user.schoolId} and s.class_id in (select class_id from teacher_classes where teacher_id = ${user.id})`;
  }
  return sql`s.school_id = ${user.schoolId} and exists (select 1 from parent_students ps where ps.student_id = s.id and ps.parent_id = ${user.id})`;
}

type Row = {
  id: number; student_id: number; student_name: string; class_id: number | null; class_name: string | null;
  kind: AbsenceKind; start_date: string; end_date: string; at_time: string | null; reason: AbsenceReason; note: string | null;
  reported_by_id: number | null; reported_by: string | null; created_at: Date; seen_by: string | null; seen_at: Date | null;
};

const toView = (user: CurrentUser) => (r: Row): AbsenceView => ({
  id: r.id,
  studentId: r.student_id,
  studentName: r.student_name,
  classId: r.class_id,
  className: r.class_name,
  kind: r.kind,
  startDate: r.start_date,
  endDate: r.end_date,
  atTime: r.at_time,
  reason: r.reason,
  note: r.note,
  reportedBy: r.reported_by,
  reportedByMe: r.reported_by_id === user.id,
  reportedAt: r.created_at.toISOString(),
  seenBy: r.seen_by,
  seenAt: r.seen_at ? r.seen_at.toISOString() : null,
});

/** Absences this user may see that end on or after `from` (a school-local date), soonest first. */
export async function absencesFor(user: CurrentUser, from: string, opts: { onDay?: string } = {}): Promise<AbsenceView[]> {
  const rows = await sql<Row[]>`
    select a.id, s.id as student_id, s.name as student_name, s.class_id, c.name as class_name,
           a.kind, to_char(a.start_date, 'YYYY-MM-DD') as start_date, to_char(a.end_date, 'YYYY-MM-DD') as end_date,
           a.at_time, a.reason, a.note, a.reported_by as reported_by_id, r.name as reported_by, a.created_at,
           v.name as seen_by, a.seen_at
    from absences a
    join students s on s.id = a.student_id
    left join classes c on c.id = s.class_id
    left join users r on r.id = a.reported_by
    left join users v on v.id = a.seen_by
    where ${visibleStudents(user)} and a.end_date >= ${from}::date
      ${opts.onDay ? sql`and a.start_date <= ${opts.onDay}::date and a.end_date >= ${opts.onDay}::date` : sql``}
    order by a.start_date asc, c.name nulls last, s.name, a.created_at`;
  return rows.map(toView(user));
}

/** One absence, if this user may see it. */
export async function absenceById(user: CurrentUser, id: number): Promise<(AbsenceView & { schoolDay: string }) | null> {
  if (!Number.isInteger(id) || id <= 0) return null;
  const [row] = await sql<Row[]>`
    select a.id, s.id as student_id, s.name as student_name, s.class_id, c.name as class_name,
           a.kind, to_char(a.start_date, 'YYYY-MM-DD') as start_date, to_char(a.end_date, 'YYYY-MM-DD') as end_date,
           a.at_time, a.reason, a.note, a.reported_by as reported_by_id, r.name as reported_by, a.created_at,
           v.name as seen_by, a.seen_at
    from absences a
    join students s on s.id = a.student_id
    left join classes c on c.id = s.class_id
    left join users r on r.id = a.reported_by
    left join users v on v.id = a.seen_by
    where a.id = ${id} and ${visibleStudents(user)}`;
  return row ? { ...toView(user)(row), schoolDay: dayIn(user.schoolTimeZone) } : null;
}

/** For staff: absences covering the school's today. */
export async function absentToday(user: CurrentUser): Promise<AbsenceView[]> {
  if (user.role === "PARENT") return [];
  const today = dayIn(user.schoolTimeZone);
  return absencesFor(user, today, { onDay: today });
}

/** Teachers to tell about a child's absence: their class teachers, or the admins if the child has no class teacher. */
export async function absenceRecipients(studentId: number): Promise<{ id: number; name: string; email: string; notify: string }[]> {
  const teachers = await sql<{ id: number; name: string; email: string; notify: string }[]>`
    select u.id, u.name, u.email, u.notify
    from students s join teacher_classes tc on tc.class_id = s.class_id join users u on u.id = tc.teacher_id
    where s.id = ${studentId}`;
  if (teachers.length) return Array.from(teachers);
  return Array.from(
    await sql<{ id: number; name: string; email: string; notify: string }[]>`
      select u.id, u.name, u.email, u.notify from students s join users u on u.school_id = s.school_id and u.role = 'ADMIN'
      where s.id = ${studentId}`,
  );
}

/** How far back the page lists past absences. */
export const HISTORY_DAYS = 30;
export const historyStart = (today: string) => addDays(today, -HISTORY_DAYS);
