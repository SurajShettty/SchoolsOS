import "server-only";
import { sql } from "./db";
import { noticeEmail, sendEmails, type EmailMessage } from "./email";
import { sendPush, type PushPayload } from "./push";
import { googleCalendarUrl } from "./calendar";
import { slotLabel, spanLabel } from "./meeting-meta";

type MeetingInfo = {
  id: number; title: string; location: string | null; slotMinutes: number; classId: number; className: string;
  organizerId: number; organizerName: string; schoolId: number; schoolName: string; timeZone: string;
};

/** The meeting plus what notices need (school name and zone). */
export async function meetingInfo(id: number): Promise<MeetingInfo | null> {
  const [m] = await sql<{
    id: number; title: string; location: string | null; slot_minutes: number; class_id: number; class_name: string;
    organizer_id: number; organizer_name: string; school_id: number; school_name: string; time_zone: string | null;
  }[]>`
    select m.id, m.title, m.location, m.slot_minutes, m.class_id, c.name as class_name, m.organizer_id, u.name as organizer_name,
           m.school_id, s.name as school_name, s.time_zone
    from meetings m join classes c on c.id = m.class_id join users u on u.id = m.organizer_id join schools s on s.id = m.school_id
    where m.id = ${id}`;
  if (!m) return null;
  return {
    id: m.id, title: m.title, location: m.location, slotMinutes: m.slot_minutes, classId: m.class_id, className: m.class_name,
    organizerId: m.organizer_id, organizerName: m.organizer_name, schoolId: m.school_id, schoolName: m.school_name,
    timeZone: m.time_zone || "UTC",
  };
}

type Parent = { id: number; name: string; email: string; children: string[] };

/** Parents of children in the class, each with their children there. `onlyStudents` narrows to those children. */
async function classParents(classId: number, onlyStudents?: number[]): Promise<Parent[]> {
  const rows = await sql<{ id: number; name: string; email: string; child: string }[]>`
    select u.id, u.name, u.email, s.name as child
    from students s join parent_students ps on ps.student_id = s.id join users u on u.id = ps.parent_id
    where s.class_id = ${classId} ${onlyStudents ? sql`and s.id = any(${onlyStudents}::int[])` : sql``}
    order by s.name`;
  const map = new Map<number, Parent>();
  for (const r of rows) {
    const p = map.get(r.id) ?? { id: r.id, name: r.name, email: r.email, children: [] };
    p.children.push(r.child);
    map.set(r.id, p);
  }
  return [...map.values()];
}

/** Parents of one child. */
async function parentsOf(studentId: number): Promise<{ id: number; name: string; email: string }[]> {
  return Array.from(
    await sql<{ id: number; name: string; email: string }[]>`
      select u.id, u.name, u.email from parent_students ps join users u on u.id = ps.parent_id where ps.student_id = ${studentId}`,
  );
}

const names = (n: string[]) => (n.length <= 1 ? (n[0] ?? "") : `${n.slice(0, -1).join(", ")} and ${n[n.length - 1]}`);
const firstName = (n: string) => n.split(" ")[0];

async function send(emails: EmailMessage[], pushes: { userId: number; payload: PushPayload }[]) {
  await Promise.all([sendEmails(emails), sendPush(pushes)]);
}

/**
 * New meeting: every parent in the class is asked to book. Like permission requests, this
 * reaches parents whatever their notification setting, because it needs an answer.
 */
export async function notifyMeetingOpened(meetingId: number, baseUrl: string, onlyStudents?: number[], reminder = false) {
  const m = await meetingInfo(meetingId);
  if (!m) return;
  const [span] = await sql<{ first: Date; last: Date }[]>`
    select min(starts_at) as first, max(ends_at) as last from meeting_slots where meeting_id = ${meetingId}`;
  const when = spanLabel(span.first?.toISOString() ?? null, span.last?.toISOString() ?? null, m.timeZone);
  const parents = await classParents(m.classId, onlyStudents);
  const link = `${baseUrl}/meetings/${meetingId}`;
  await send(
    parents.map((p) =>
      noticeEmail({
        to: p.email, kind: "meeting", schoolId: m.schoolId, schoolName: m.schoolName,
        subject: `${reminder ? "Reminder: book" : "Book"} your meeting with ${m.organizerName} (${m.className})`,
        heading: m.title,
        paragraphs: [
          `Hi ${firstName(p.name)},`,
          `${m.organizerName} has opened meeting slots for ${m.className}. Please pick a time for ${names(p.children)}.`,
        ],
        highlight: [`When: ${when}`, `${m.slotMinutes}-minute slots`, ...(m.location ? [`Where: ${m.location}`] : [])],
        button: { label: "Pick a time", url: link },
        footer: "You get this because your child is in this class. Booking takes a few seconds.",
      }),
    ),
    parents.map((p) => ({
      userId: p.id,
      payload: {
        title: `${reminder ? "Reminder: book" : "Book"} a meeting with ${m.organizerName}`,
        body: `${m.className} · ${when}. Pick a time for ${names(p.children.map(firstName))}.`,
        url: `/meetings/${meetingId}`,
        tag: `meeting-${meetingId}`,
      },
    })),
  );
}

type SlotInfo = { id: number; startsAt: string; endsAt: string; studentId: number; studentName: string };

async function slotInfo(slotId: number): Promise<SlotInfo | null> {
  const [s] = await sql<{ id: number; starts_at: Date; ends_at: Date; student_id: number | null; name: string | null }[]>`
    select sl.id, sl.starts_at, sl.ends_at, sl.student_id, s.name from meeting_slots sl left join students s on s.id = sl.student_id
    where sl.id = ${slotId}`;
  if (!s || s.student_id === null) return null;
  return { id: s.id, startsAt: s.starts_at.toISOString(), endsAt: s.ends_at.toISOString(), studentId: s.student_id, studentName: s.name! };
}

/** Booked or changed: confirm to the parent who booked (with a calendar link) and tell the organizer. */
export async function notifyBooked(meetingId: number, slotId: number, parent: { id: number; name: string; email: string }, baseUrl: string, changed: boolean) {
  const m = await meetingInfo(meetingId);
  const s = await slotInfo(slotId);
  if (!m || !s) return;
  const when = slotLabel(s.startsAt, s.endsAt, m.timeZone);
  const link = `${baseUrl}/meetings/${meetingId}`;
  const calendar = googleCalendarUrl({
    id: s.id, kind: "meeting-slot", title: `Meeting with ${m.organizerName} about ${s.studentName}`,
    description: `${m.title} (${m.className})`, location: m.location, start: s.startsAt, end: s.endsAt, url: link, schoolName: m.schoolName,
  });
  await send(
    [
      noticeEmail({
        to: parent.email, kind: "meeting", schoolId: m.schoolId, schoolName: m.schoolName,
        subject: `${changed ? "Changed" : "Booked"}: meeting about ${firstName(s.studentName)}, ${when}`,
        heading: changed ? "Your meeting time has changed" : "Your meeting is booked",
        paragraphs: [`You’re meeting ${m.organizerName} about ${s.studentName}.`],
        highlight: [when, ...(m.location ? [m.location] : [])],
        extraLink: { label: "+ Add to Google Calendar", url: calendar },
        button: { label: "See or change your booking", url: link },
        footer: "You can change or cancel your booking in SchoolsOS until the meeting starts.",
      }),
    ],
    [{
      userId: m.organizerId,
      payload: {
        title: `${s.studentName}: meeting ${changed ? "moved" : "booked"}`,
        body: `${when} · by ${parent.name}`,
        url: `/meetings/${meetingId}`,
        tag: `meeting-${meetingId}-organizer`,
      },
    }].filter((x) => x.userId !== parent.id),
  );
}

/** A parent cancelled: tell the organizer. */
export async function notifyParentCancelled(meetingId: number, studentName: string, startsAt: string, endsAt: string, parentName: string) {
  const m = await meetingInfo(meetingId);
  if (!m) return;
  await sendPush([{
    userId: m.organizerId,
    payload: {
      title: `${studentName}: booking cancelled`,
      body: `${slotLabel(startsAt, endsAt, m.timeZone)} is free again · by ${parentName}`,
      url: `/meetings/${meetingId}`,
      tag: `meeting-${meetingId}-organizer`,
    },
  }]);
}

/** The school cancelled a child's booking (removed it, or deleted the whole meeting): tell the child's parents. */
export async function notifyBookingCancelled(
  m: MeetingInfo, booking: { studentId: number; studentName: string; startsAt: string; endsAt: string }, baseUrl: string, meetingDeleted: boolean,
) {
  const parents = await parentsOf(booking.studentId);
  const when = slotLabel(booking.startsAt, booking.endsAt, m.timeZone);
  const link = meetingDeleted ? `${baseUrl}/` : `${baseUrl}/meetings/${m.id}`;
  await send(
    parents.map((p) =>
      noticeEmail({
        to: p.email, kind: "meeting", schoolId: m.schoolId, schoolName: m.schoolName,
        subject: `Cancelled: meeting about ${firstName(booking.studentName)}, ${when}`,
        heading: meetingDeleted ? "Meeting cancelled" : "Your meeting slot was cancelled",
        paragraphs: [
          `Hi ${firstName(p.name)},`,
          meetingDeleted
            ? `${m.organizerName} has cancelled “${m.title}”, so your meeting about ${booking.studentName} on ${when} won’t go ahead.`
            : `${m.organizerName} cancelled your meeting about ${booking.studentName} on ${when}. Please pick another time.`,
        ],
        button: meetingDeleted ? { label: "Open SchoolsOS", url: link } : { label: "Pick another time", url: link },
        footer: "Questions? Message the teacher in SchoolsOS.",
      }),
    ),
    parents.map((p) => ({
      userId: p.id,
      payload: {
        title: meetingDeleted ? `Meeting cancelled: ${m.title}` : `Pick a new meeting time for ${firstName(booking.studentName)}`,
        body: `${when} with ${m.organizerName} was cancelled.`,
        url: meetingDeleted ? "/" : `/meetings/${m.id}`,
        tag: `meeting-${m.id}`,
      },
    })),
  );
}

/**
 * The day before: remind each booked family. Safe to call often and from several places:
 * each slot is claimed once. Returns how many slots were reminded.
 */
export async function sendMeetingReminders(baseUrl: string): Promise<number> {
  const due = await sql<{ id: number; meeting_id: number }[]>`
    update meeting_slots set reminded_at = now()
    where student_id is not null and reminded_at is null and starts_at > now() and starts_at <= now() + interval '24 hours'
    returning id, meeting_id`;
  for (const d of due) {
    try {
      const m = await meetingInfo(d.meeting_id);
      const s = await slotInfo(d.id);
      if (!m || !s) continue;
      const when = slotLabel(s.startsAt, s.endsAt, m.timeZone);
      const parents = await parentsOf(s.studentId);
      const link = `${baseUrl}/meetings/${m.id}`;
      await send(
        parents.map((p) =>
          noticeEmail({
            to: p.email, kind: "meeting", schoolId: m.schoolId, schoolName: m.schoolName,
            subject: `Reminder: meeting about ${firstName(s.studentName)}, ${when}`,
            heading: "Your meeting is coming up",
            paragraphs: [`Hi ${firstName(p.name)},`, `A reminder that you’re meeting ${m.organizerName} about ${s.studentName}.`],
            highlight: [when, ...(m.location ? [m.location] : [])],
            button: { label: "See your booking", url: link },
            footer: "Can’t make it? Change or cancel your booking in SchoolsOS.",
          }),
        ),
        parents.map((p) => ({
          userId: p.id,
          payload: { title: `Meeting about ${firstName(s.studentName)} soon`, body: `${when}${m.location ? ` · ${m.location}` : ""}`, url: `/meetings/${m.id}`, tag: `meeting-${m.id}` },
        })),
      );
    } catch (e) {
      console.error(`Meeting reminder for slot ${d.id} failed:`, e);
    }
  }
  return due.length;
}
