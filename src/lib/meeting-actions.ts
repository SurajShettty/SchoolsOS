"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser, type CurrentUser } from "./auth";
import { sql } from "./db";
import { appUrl } from "./email";
import { postableClasses } from "./queries";
import { parseLocalDateTime } from "./time";
import { isDay, isTime } from "./absence-meta";
import { MAX_DAYS_AHEAD, MAX_SLOTS, SLOT_LENGTHS } from "./meeting-meta";
import {
  meetingInfo, notifyBooked, notifyBookingCancelled, notifyMeetingOpened, notifyParentCancelled,
} from "./meeting-notify";
import type { FormState } from "./actions";

const str = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();
const REMIND_GAP_HOURS = 12;

function refresh() {
  revalidatePath("/", "layout");
}

/** A teacher (for a class they teach) or an admin offers meeting slots; the class's parents are asked to book. */
export async function createMeeting(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser(["ADMIN", "TEACHER"]);
  const classId = Number(str(fd, "classId"));
  if (!(await postableClasses(user)).some((c) => c.id === classId)) return { error: "Choose one of your classes." };

  const title = str(fd, "title") || "Parent–teacher meetings";
  const location = str(fd, "location");
  const note = str(fd, "note");
  const minutes = Number(str(fd, "slotMinutes"));
  if (title.length < 3 || title.length > 120) return { error: "Give it a title of 3 to 120 characters." };
  if (location.length > 200) return { error: "Keep the place under 200 characters." };
  if (note.length > 1000) return { error: "Keep the note under 1,000 characters." };
  if (!(SLOT_LENGTHS as readonly number[]).includes(minutes)) return { error: "Choose how long each meeting is." };

  // One or more blocks of time, each cut into back-to-back slots.
  const days = fd.getAll("day").map(String);
  const froms = fd.getAll("from").map(String);
  const tos = fd.getAll("to").map(String);
  if (!days.length) return { error: "Add at least one day and time." };
  const blocks: { start: Date; end: Date }[] = [];
  for (let i = 0; i < days.length; i++) {
    const [day, from, to] = [days[i].trim(), (froms[i] ?? "").trim(), (tos[i] ?? "").trim()];
    if (!isDay(day) || !isTime(from) || !isTime(to)) return { error: "Fill in the day, start and end time for each block." };
    const start = parseLocalDateTime(`${day}T${from}`, user.schoolTimeZone);
    const end = parseLocalDateTime(`${day}T${to}`, user.schoolTimeZone);
    if (!start || !end) return { error: "One of the times isn’t valid." };
    if (end <= start) return { error: "Each block has to end after it starts." };
    if (start.getTime() < Date.now()) return { error: "Pick times that haven’t passed yet." };
    if (start.getTime() > Date.now() + MAX_DAYS_AHEAD * 864e5) return { error: `Meetings can be up to ${MAX_DAYS_AHEAD} days ahead.` };
    blocks.push({ start, end });
  }
  blocks.sort((a, b) => a.start.getTime() - b.start.getTime());
  for (let i = 1; i < blocks.length; i++) {
    if (blocks[i].start < blocks[i - 1].end) return { error: "Two of the time blocks overlap." };
  }
  const slots: { starts_at: Date; ends_at: Date }[] = [];
  for (const b of blocks) {
    for (let t = b.start.getTime(); t + minutes * 60_000 <= b.end.getTime(); t += minutes * 60_000) {
      slots.push({ starts_at: new Date(t), ends_at: new Date(t + minutes * 60_000) });
    }
  }
  if (!slots.length) return { error: `Each block needs room for at least one ${minutes}-minute meeting.` };
  if (slots.length > MAX_SLOTS) return { error: `That’s ${slots.length} slots. Offer up to ${MAX_SLOTS} at a time.` };

  const id = await sql.begin(async (tx) => {
    const [m] = await tx<{ id: number }[]>`
      insert into meetings (school_id, class_id, organizer_id, title, location, note, slot_minutes)
      values (${user.schoolId}, ${classId}, ${user.id}, ${title}, ${location || null}, ${note || null}, ${minutes})
      returning id`;
    await tx`insert into meeting_slots ${tx(slots.map((s) => ({ ...s, meeting_id: m.id })))}`;
    return m.id;
  });

  const baseUrl = await appUrl();
  after(() => notifyMeetingOpened(id, baseUrl));
  refresh();
  redirect(`/meetings/${id}`);
}

/** Load a meeting the signed-in staff member may manage (its organizer, or an admin). */
async function managed(user: CurrentUser, meetingId: number) {
  const [m] = await sql<{ id: number; organizer_id: number }[]>`
    select id, organizer_id from meetings where id = ${meetingId} and school_id = ${user.schoolId}`;
  return m && (user.role === "ADMIN" || m.organizer_id === user.id) ? m : null;
}

class Taken extends Error {}

/** A parent books (or moves to) a slot for one of their children. */
export async function bookSlot(slotId: number, studentId: number): Promise<FormState> {
  const user = await requireUser(["PARENT"]);
  const [slot] = await sql<{ id: number; meeting_id: number; starts_at: Date; student_id: number | null; class_id: number }[]>`
    select sl.id, sl.meeting_id, sl.starts_at, sl.student_id, m.class_id
    from meeting_slots sl join meetings m on m.id = sl.meeting_id
    where sl.id = ${Number(slotId) || 0} and m.school_id = ${user.schoolId}`;
  if (!slot) return { error: "This time is no longer offered." };
  const [child] = await sql<{ id: number }[]>`
    select s.id from students s join parent_students ps on ps.student_id = s.id and ps.parent_id = ${user.id}
    where s.id = ${Number(studentId) || 0} and s.class_id = ${slot.class_id}`;
  if (!child) return { error: "This meeting isn’t for your child." };
  if (slot.starts_at.getTime() <= Date.now()) return { error: "That time has already passed." };
  if (slot.student_id === child.id) return { ok: true, at: Date.now() };

  let changed = false;
  try {
    await sql.begin(async (tx) => {
      const [current] = await tx<{ id: number; starts_at: Date }[]>`
        select id, starts_at from meeting_slots where meeting_id = ${slot.meeting_id} and student_id = ${child.id} for update`;
      if (current) {
        if (current.starts_at.getTime() <= Date.now()) throw new Taken("Your meeting has already started.");
        await tx`update meeting_slots set student_id = null, booked_by = null, booked_at = null, reminded_at = null where id = ${current.id}`;
        changed = true;
      }
      // Only if still free: two parents tapping the same time can't both get it.
      const took = await tx`
        update meeting_slots
        set student_id = ${child.id}, booked_by = ${user.id}, booked_at = now(),
            -- Booked within a day of the meeting: the confirmation is the reminder.
            reminded_at = case when starts_at <= now() + interval '24 hours' then now() else null end
        where id = ${slot.id} and student_id is null
        returning id`;
      if (!took.length) throw new Taken("Someone just took that time. Please pick another.");
    });
  } catch (e) {
    if (e instanceof Taken) return { error: e.message };
    throw e;
  }

  const baseUrl = await appUrl();
  after(() => notifyBooked(slot.meeting_id, slot.id, user, baseUrl, changed));
  refresh();
  return { ok: true, at: Date.now() };
}

/** A parent gives up their child's slot. */
export async function cancelBooking(slotId: number): Promise<FormState> {
  const user = await requireUser(["PARENT"]);
  const [slot] = await sql<{ id: number; meeting_id: number; starts_at: Date; ends_at: Date; name: string }[]>`
    select sl.id, sl.meeting_id, sl.starts_at, sl.ends_at, s.name
    from meeting_slots sl join students s on s.id = sl.student_id
    join parent_students ps on ps.student_id = s.id and ps.parent_id = ${user.id}
    where sl.id = ${Number(slotId) || 0}`;
  if (!slot) return { error: "This booking no longer exists." };
  if (slot.starts_at.getTime() <= Date.now()) return { error: "This meeting has already started." };
  await sql`update meeting_slots set student_id = null, booked_by = null, booked_at = null, reminded_at = null where id = ${slot.id}`;
  after(() => notifyParentCancelled(slot.meeting_id, slot.name, slot.starts_at.toISOString(), slot.ends_at.toISOString(), user.name));
  refresh();
  return { ok: true, at: Date.now() };
}

/** The organizer or an admin frees a booked slot; the family is asked to pick another time. */
export async function removeBooking(slotId: number): Promise<FormState> {
  const user = await requireUser(["ADMIN", "TEACHER"]);
  const [slot] = await sql<{ id: number; meeting_id: number; starts_at: Date; ends_at: Date; student_id: number | null; name: string | null }[]>`
    select sl.id, sl.meeting_id, sl.starts_at, sl.ends_at, sl.student_id, s.name
    from meeting_slots sl left join students s on s.id = sl.student_id where sl.id = ${Number(slotId) || 0}`;
  if (!slot || !(await managed(user, slot.meeting_id))) return { error: "You can’t change this meeting." };
  if (slot.student_id === null) return { ok: true, at: Date.now() };
  if (slot.starts_at.getTime() <= Date.now()) return { error: "This meeting has already started." };
  await sql`update meeting_slots set student_id = null, booked_by = null, booked_at = null, reminded_at = null where id = ${slot.id}`;
  const m = await meetingInfo(slot.meeting_id);
  const baseUrl = await appUrl();
  if (m) {
    const booking = { studentId: slot.student_id, studentName: slot.name!, startsAt: slot.starts_at.toISOString(), endsAt: slot.ends_at.toISOString() };
    after(() => notifyBookingCancelled(m, booking, baseUrl, false));
  }
  refresh();
  return { ok: true, at: Date.now() };
}

/** Cancel the whole meeting. Families with upcoming bookings are told. */
export async function deleteMeeting(meetingId: number): Promise<FormState> {
  const user = await requireUser(["ADMIN", "TEACHER"]);
  if (!(await managed(user, meetingId))) return { error: "You can’t change this meeting." };
  const m = await meetingInfo(meetingId);
  const bookings = await sql<{ student_id: number; name: string; starts_at: Date; ends_at: Date }[]>`
    select sl.student_id, s.name, sl.starts_at, sl.ends_at from meeting_slots sl join students s on s.id = sl.student_id
    where sl.meeting_id = ${meetingId} and sl.starts_at > now()`;
  await sql`delete from meetings where id = ${meetingId}`;
  if (m && bookings.length) {
    const baseUrl = await appUrl();
    after(async () => {
      for (const b of bookings) {
        await notifyBookingCancelled(m, { studentId: b.student_id, studentName: b.name, startsAt: b.starts_at.toISOString(), endsAt: b.ends_at.toISOString() }, baseUrl, true);
      }
    });
  }
  refresh();
  redirect("/events");
}

/** Remind the parents of children without a slot. At most every 12 hours. */
export async function remindUnbooked(meetingId: number): Promise<FormState & { sent?: number }> {
  const user = await requireUser(["ADMIN", "TEACHER"]);
  if (!(await managed(user, meetingId))) return { error: "You can’t change this meeting." };
  const [m] = await sql<{ class_id: number; reminder_at: Date | null; free_ahead: number }[]>`
    select m.class_id, m.reminder_at,
           (select count(*)::int from meeting_slots sl where sl.meeting_id = m.id and sl.student_id is null and sl.starts_at > now()) as free_ahead
    from meetings m where m.id = ${meetingId}`;
  if (m.reminder_at && Date.now() - m.reminder_at.getTime() < REMIND_GAP_HOURS * 3600_000) {
    return { error: `A reminder already went out in the last ${REMIND_GAP_HOURS} hours.` };
  }
  if (!m.free_ahead) return { error: "There are no free times left to book." };
  const waiting = await sql<{ id: number; parents: number }[]>`
    select s.id, (select count(*)::int from parent_students ps where ps.student_id = s.id) as parents
    from students s
    where s.class_id = ${m.class_id}
      and not exists (select 1 from meeting_slots sl where sl.meeting_id = ${meetingId} and sl.student_id = s.id)`;
  const ids = waiting.filter((w) => w.parents > 0).map((w) => w.id);
  if (!ids.length) return { error: "Every child with a parent account has a time booked." };
  await sql`update meetings set reminder_at = now() where id = ${meetingId}`;
  const baseUrl = await appUrl();
  after(() => notifyMeetingOpened(meetingId, baseUrl, ids, true));
  refresh();
  return { ok: true, at: Date.now(), sent: ids.length };
}
