"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "./auth";
import type postgres from "postgres";
import { sql } from "./db";
import { clock } from "./office-hours";
import { dayName, minutesOf, TIME_RE } from "./timetable-meta";
import type { FormState } from "./actions";
import { canEditTimetable, editableClassIds } from "./timetable";
import { previewTimetableImport, runTimetableImport, type ImportMode, type TTPlan } from "./timetable-import";
import { noteChange } from "./timetable-notify";

const MAX_PER_DAY = 20;
type Tx = postgres.TransactionSql;

type Fields = { start: string; end: string; subject: string; teacherId: number | null; room: string | null };

/** Read and check the shared fields; an error message, or the cleaned values. */
async function readFields(schoolId: number, fd: FormData): Promise<string | Fields> {
  const start = String(fd.get("start") ?? "").trim();
  const end = String(fd.get("end") ?? "").trim();
  const subject = String(fd.get("subject") ?? "").trim().replace(/\s+/g, " ");
  const room = String(fd.get("room") ?? "").trim().replace(/\s+/g, " ") || null;
  const teacherRaw = String(fd.get("teacher") ?? "").trim();
  if (!subject) return "Add the subject (or a name like Break or Lunch).";
  if (subject.length > 60) return "Keep the subject under 60 characters.";
  if (room && room.length > 40) return "Keep the room under 40 characters.";
  if (!TIME_RE.test(start)) return "Pick a start time.";
  if (!TIME_RE.test(end)) return "Pick an end time.";
  if (minutesOf(end) <= minutesOf(start)) return "The period has to end after it starts.";
  let teacherId: number | null = null;
  if (teacherRaw) {
    teacherId = Number(teacherRaw);
    const [t] = await sql`select 1 from users where id = ${teacherId} and school_id = ${schoolId} and role in ('TEACHER','ADMIN')`;
    if (!Number.isInteger(teacherId) || !t) return "Pick a teacher from the list.";
  }
  return { start, end, subject, teacherId, room };
}

/**
 * Overlaps with the class's other periods, or the teacher's periods elsewhere, on these days.
 * Runs inside the transaction that writes, after the school's timetable lock.
 */
async function clash(tx: Tx, classId: number, days: number[], f: Fields, exceptId = 0): Promise<string | null> {
  const [c] = await tx<{ className: string; subject: string; day: number; start: string; end: string }[]>`
    select c.name as "className", tp.subject, tp.day, to_char(tp.starts_at, 'HH24:MI') as start, to_char(tp.ends_at, 'HH24:MI') as end
    from timetable_periods tp join classes c on c.id = tp.class_id
    where tp.class_id = ${classId} and tp.day = any(${days}::int[]) and tp.id <> ${exceptId}
      and tp.starts_at < ${f.end}::time and tp.ends_at > ${f.start}::time
    order by tp.day = 0, tp.day, tp.starts_at limit 1`;
  if (c) return `${c.className} already has ${c.subject} on ${dayName(c.day)}, ${clock(c.start)} – ${clock(c.end)}.`;
  if (f.teacherId) {
    const [t] = await tx<{ teacher: string; className: string; day: number; start: string; end: string }[]>`
      select u.name as teacher, c.name as "className", tp.day, to_char(tp.starts_at, 'HH24:MI') as start, to_char(tp.ends_at, 'HH24:MI') as end
      from timetable_periods tp join classes c on c.id = tp.class_id join users u on u.id = tp.teacher_id
      where tp.teacher_id = ${f.teacherId} and tp.day = any(${days}::int[]) and tp.id <> ${exceptId}
        and tp.starts_at < ${f.end}::time and tp.ends_at > ${f.start}::time
      order by tp.day = 0, tp.day, tp.starts_at limit 1`;
    if (t) return `${t.teacher} is teaching ${t.className} then (${dayName(t.day)}, ${clock(t.start)} – ${clock(t.end)}).`;
  }
  const [full] = await tx<{ day: number }[]>`
    select day from timetable_periods where class_id = ${classId} and day = any(${days}::int[]) and id <> ${exceptId}
    group by day having count(*) >= ${MAX_PER_DAY} limit 1`;
  if (full) return `${dayName(full.day)} already has ${MAX_PER_DAY} periods, the most a day can hold.`;
  return null;
}

/** One writer per school at a time, so two admins can't create the same clash together. */
const lock = (tx: Tx, schoolId: number) => tx`select pg_advisory_xact_lock(hashtext('timetable'), ${schoolId})`;

const NOT_YOURS = "Only admins and this class's teachers can change its timetable.";

const done = (): FormState => {
  revalidatePath("/timetable");
  revalidatePath("/");
  return { ok: true, at: Date.now() };
};

/** Admins and the class's teachers: add a period to a class on one or more weekdays. */
export async function addPeriods(classId: number, _: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireUser(["ADMIN", "TEACHER"]);
  if (!(await canEditTimetable(admin, classId))) return { error: NOT_YOURS };
  const days = [...new Set(fd.getAll("day").map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
  if (!days.length) return { error: "Pick at least one day." };
  const f = await readFields(admin.schoolId, fd);
  if (typeof f === "string") return { error: f };
  const error = await sql.begin(async (tx) => {
    await lock(tx, admin.schoolId);
    const problem = await clash(tx, classId, days, f);
    if (problem) return problem;
    await noteChange(tx, admin.schoolId, classId, admin.id);
    await tx`insert into timetable_periods ${tx(days.map((day) => ({
      school_id: admin.schoolId, class_id: classId, day, starts_at: f.start, ends_at: f.end,
      subject: f.subject, teacher_id: f.teacherId, room: f.room,
    })))}`;
    return null;
  });
  return error ? { error } : done();
}

/** Admins and the class's teachers: change one period (its day too). */
export async function updatePeriod(periodId: number, _: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireUser(["ADMIN", "TEACHER"]);
  const day = Number(fd.get("day"));
  if (!Number.isInteger(day) || day < 0 || day > 6) return { error: "Pick a day." };
  const f = await readFields(admin.schoolId, fd);
  if (typeof f === "string") return { error: f };
  const error = await sql.begin(async (tx) => {
    await lock(tx, admin.schoolId);
    const [p] = await tx<{ classId: number }[]>`
      select class_id as "classId" from timetable_periods where id = ${periodId} and school_id = ${admin.schoolId} for update`;
    if (!p) return "That period was removed. Refresh to see the latest timetable.";
    if (!(await canEditTimetable(admin, p.classId))) return NOT_YOURS;
    const problem = await clash(tx, p.classId, [day], f, periodId);
    if (problem) return problem;
    await noteChange(tx, admin.schoolId, p.classId, admin.id);
    await tx`update timetable_periods set day = ${day}, starts_at = ${f.start}, ends_at = ${f.end},
              subject = ${f.subject}, teacher_id = ${f.teacherId}, room = ${f.room}
             where id = ${periodId}`;
    return null;
  });
  return error ? { error } : done();
}

/** Admins and the class's teachers: remove a period (already gone is fine). */
export async function deletePeriod(periodId: number): Promise<FormState> {
  const user = await requireUser(["ADMIN", "TEACHER"]);
  const error = await sql.begin(async (tx) => {
    await lock(tx, user.schoolId);
    const [p] = await tx<{ classId: number }[]>`
      select class_id as "classId" from timetable_periods where id = ${periodId} and school_id = ${user.schoolId} for update`;
    if (!p) return null;
    if (!(await canEditTimetable(user, p.classId))) return NOT_YOURS;
    await noteChange(tx, user.schoolId, p.classId, user.id);
    await tx`delete from timetable_periods where id = ${periodId}`;
    return null;
  });
  return error ? { error } : done();
}

// ---------- Import from a spreadsheet ----------

export type TimetableImportState = {
  error?: string;
  stage?: "preview" | "done";
  mode?: ImportMode;
  csv?: string;
  plan?: TTPlan;
  at?: number;
};

const MAX_CSV_BYTES = 1024 * 1024;

/** Admins (any class) and teachers (their classes): preview a timetable file, then (confirm=1) import it. */
export async function importTimetable(_: TimetableImportState, fd: FormData): Promise<TimetableImportState> {
  const user = await requireUser(["ADMIN", "TEACHER"]);
  const allowed = await editableClassIds(user);
  if (allowed !== null && !allowed.length) return { error: "You don't teach any classes yet, so there's no timetable you can change." };
  const mode: ImportMode = fd.get("mode") === "add" ? "add" : "replace";
  let csv = String(fd.get("csv") ?? "");
  const file = fd.get("file");
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_CSV_BYTES) return { error: "That file is too big. Timetables fit in well under 1 MB; check it's the right file.", mode };
    csv = await file.text();
  }
  if (!csv.trim()) return { error: "Choose a CSV file or paste the rows.", mode };

  if (fd.get("confirm") !== "1") {
    const res = await previewTimetableImport(user.schoolId, allowed, mode, csv);
    if ("error" in res) return { error: res.error, mode };
    return { stage: "preview", mode, csv, plan: res.plan, at: Date.now() };
  }
  const res = await runTimetableImport(user.schoolId, user.id, allowed, mode, csv);
  if ("error" in res) return { error: res.error, mode, csv, plan: res.plan, stage: res.plan ? "preview" : undefined, at: Date.now() };
  revalidatePath("/timetable");
  revalidatePath("/");
  return { stage: "done", mode, plan: res.plan, at: Date.now() };
}
