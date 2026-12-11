"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { requireUser } from "./auth";
import { sql } from "./db";
import { absenceEmail, appUrl, sendEmails } from "./email";
import { sendPush } from "./push";
import { absenceById, absenceRecipients } from "./absences";
import {
  ABSENCE_KINDS, ABSENCE_REASONS, AHEAD_DAYS, BACK_DAYS, MAX_SPAN_DAYS, dayIn, daysBetween, describeAbsence, isDay, isTime, reasonLabel,
  type AbsenceKind, type AbsenceReason,
} from "./absence-meta";
import type { FormState } from "./actions";

const str = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();

/** A parent reports a child away, arriving late or leaving early. Their class teachers are told. */
export async function reportAbsence(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser(["PARENT"]);
  const studentId = Number(str(fd, "studentId"));
  const kind = str(fd, "kind") as AbsenceKind;
  const reason = str(fd, "reason") as AbsenceReason;
  const note = str(fd, "note");
  const start = str(fd, "date");
  const today = dayIn(user.schoolTimeZone);

  const [child] = await sql<{ id: number; name: string; class_name: string | null }[]>`
    select s.id, s.name, c.name as class_name
    from parent_students ps join students s on s.id = ps.student_id left join classes c on c.id = s.class_id
    where ps.parent_id = ${user.id} and s.id = ${Number.isInteger(studentId) ? studentId : 0}`;
  if (!child) return { error: "Choose which child." };
  if (!ABSENCE_KINDS.some((k) => k.key === kind)) return { error: "Choose away, late or leaving early." };
  if (!ABSENCE_REASONS.some((r) => r.key === reason)) return { error: "Choose a reason." };
  if (note.length > 500) return { error: "Keep the note under 500 characters." };
  if (!isDay(start)) return { error: "Choose a date." };
  if (daysBetween(today, start) < -BACK_DAYS) return { error: `You can report up to ${BACK_DAYS} days back.` };
  if (daysBetween(today, start) > AHEAD_DAYS) return { error: `You can report up to ${AHEAD_DAYS} days ahead.` };

  let end = start;
  let atTime: string | null = null;
  if (kind === "absent") {
    const until = str(fd, "until");
    if (until) {
      if (!isDay(until)) return { error: "Choose a valid last day." };
      if (until < start) return { error: "The last day can't be before the first." };
      if (daysBetween(start, until) >= MAX_SPAN_DAYS) return { error: `Report up to ${MAX_SPAN_DAYS} days at a time.` };
      end = until;
    }
  } else {
    atTime = str(fd, "time");
    if (!isTime(atTime)) return { error: kind === "late" ? "Choose roughly when they'll arrive." : "Choose when you'll pick them up." };
  }

  const [clash] = await sql`
    select 1 from absences
    where student_id = ${child.id} and kind = ${kind} and start_date <= ${end}::date and end_date >= ${start}::date`;
  if (clash) return { error: `That’s already reported for ${child.name}. Cancel the earlier report first to change it.` };

  await sql`
    insert into absences (school_id, student_id, reported_by, kind, start_date, end_date, at_time, reason, note)
    values (${user.schoolId}, ${child.id}, ${user.id}, ${kind}, ${start}::date, ${end}::date, ${atTime}, ${reason}, ${note || null})`;

  // Tell the class teachers, unless it's all in the past.
  if (end >= today) {
    const baseUrl = await appUrl();
    const summary = describeAbsence({ kind, startDate: start, endDate: end, atTime }, today);
    after(async () => {
      const teachers = await absenceRecipients(child.id);
      await Promise.all([
        sendPush(
          teachers.map((t) => ({
            userId: t.id,
            // The note can be medical: it stays in the app.
            payload: {
              title: `${child.name}: ${summary.charAt(0).toLowerCase()}${summary.slice(1)}`,
              body: `${reasonLabel(reason)} · reported by ${user.name}`,
              url: "/absences",
              tag: `absence-${child.id}-${start}`,
            },
          })),
        ),
        sendEmails(
          teachers
            .filter((t) => t.notify !== "none")
            .map((t) =>
              absenceEmail({
                to: t.email, toName: t.name, studentName: child.name, className: child.class_name, summary,
                reason: reasonLabel(reason), parentName: user.name, hasNote: !!note,
                schoolName: user.schoolName, schoolId: user.schoolId, link: `${baseUrl}/absences`,
              }),
            ),
        ),
      ]);
    });
  }

  revalidatePath("/absences");
  revalidatePath("/", "layout");
  return { ok: true, at: Date.now() };
}

/** A parent takes back a report that hasn't ended yet. */
export async function cancelAbsence(id: number): Promise<FormState> {
  const user = await requireUser(["PARENT"]);
  const a = await absenceById(user, id);
  if (!a) return { error: "This report no longer exists." };
  if (a.endDate < a.schoolDay) return { error: "Past reports can't be cancelled." };
  await sql`delete from absences where id = ${id}`;
  revalidatePath("/absences");
  revalidatePath("/", "layout");
  return { ok: true, at: Date.now() };
}

/** A class teacher or admin marks a report as seen, which the parent sees. */
export async function markAbsenceSeen(id: number): Promise<FormState> {
  const user = await requireUser(["ADMIN", "TEACHER"]);
  const a = await absenceById(user, id);
  if (!a) return { error: "This report no longer exists." };
  await sql`update absences set seen_by = ${user.id}, seen_at = now() where id = ${id} and seen_at is null`;
  revalidatePath("/absences");
  revalidatePath("/", "layout");
  return { ok: true, at: Date.now() };
}

