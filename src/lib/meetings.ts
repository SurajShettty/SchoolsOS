import "server-only";
import { sql } from "./db";
import type { CurrentUser } from "./auth";

export type MeetingSummary = {
  id: number;
  title: string;
  location: string | null;
  note: string | null;
  slotMinutes: number;
  classId: number;
  className: string;
  organizer: { id: number; name: string };
  firstStart: string | null;
  lastEnd: string | null;
  total: number;
  booked: number;
  /** Free slots that haven't started yet. */
  freeAhead: number;
  /** The organizer or an admin: can change bookings, remind and delete. */
  canManage: boolean;
  /** Parents: each of their children in this class, and the slot they hold. */
  myChildren: { studentId: number; name: string; slot: { id: number; startsAt: string; endsAt: string } | null }[];
};

export type SlotView = {
  id: number;
  startsAt: string;
  endsAt: string;
  /** Who holds it. Parents only see their own children here; others' bookings are just "taken". */
  student: { id: number; name: string; parents: string[] } | null;
  taken: boolean;
  mine: boolean;
};

export type MeetingDetail = MeetingSummary & {
  slots: SlotView[];
  /** Staff: children in the class with no slot yet (with their parents’ names; empty means no parent account). */
  unbooked: { studentId: number; name: string; parents: string[] }[];
};

type Row = {
  id: number; title: string; location: string | null; note: string | null; slot_minutes: number;
  class_id: number; class_name: string; organizer_id: number; organizer_name: string;
  first_start: Date | null; last_end: Date | null; total: number; booked: number; free_ahead: number;
};

/** Meetings this user may see: admins all of the school's, teachers their classes', parents their children's classes'. */
function visible(user: CurrentUser) {
  if (user.role === "ADMIN") return sql`m.school_id = ${user.schoolId}`;
  if (user.role === "TEACHER") {
    return sql`m.school_id = ${user.schoolId} and (m.organizer_id = ${user.id} or m.class_id in (select class_id from teacher_classes where teacher_id = ${user.id}))`;
  }
  return sql`m.school_id = ${user.schoolId} and m.class_id in (
    select s.class_id from parent_students ps join students s on s.id = ps.student_id where ps.parent_id = ${user.id})`;
}

const iso = (d: Date | null) => (d ? d.toISOString() : null);

async function summaries(user: CurrentUser, where: ReturnType<typeof sql>): Promise<MeetingSummary[]> {
  const rows = await sql<Row[]>`
    select m.id, m.title, m.location, m.note, m.slot_minutes, m.class_id, c.name as class_name,
           m.organizer_id, u.name as organizer_name,
           min(sl.starts_at) as first_start, max(sl.ends_at) as last_end,
           count(sl.id)::int as total, count(sl.student_id)::int as booked,
           count(sl.id) filter (where sl.student_id is null and sl.starts_at > now())::int as free_ahead
    from meetings m
    join classes c on c.id = m.class_id
    join users u on u.id = m.organizer_id
    left join meeting_slots sl on sl.meeting_id = m.id
    where ${visible(user)} and ${where}
    group by m.id, c.name, u.name
    order by min(sl.starts_at) asc nulls last`;
  if (!rows.length) return [];

  const mine = new Map<number, MeetingSummary["myChildren"]>();
  if (user.role === "PARENT") {
    const kids = await sql<{ meeting_id: number; student_id: number; name: string; slot_id: number | null; starts_at: Date | null; ends_at: Date | null }[]>`
      select m.id as meeting_id, s.id as student_id, s.name, sl.id as slot_id, sl.starts_at, sl.ends_at
      from meetings m
      join students s on s.class_id = m.class_id
      join parent_students ps on ps.student_id = s.id and ps.parent_id = ${user.id}
      left join meeting_slots sl on sl.meeting_id = m.id and sl.student_id = s.id
      where m.id = any(${rows.map((r) => r.id)}::int[])
      order by s.name`;
    for (const k of kids) {
      mine.set(k.meeting_id, [
        ...(mine.get(k.meeting_id) ?? []),
        {
          studentId: k.student_id,
          name: k.name,
          slot: k.slot_id ? { id: k.slot_id, startsAt: k.starts_at!.toISOString(), endsAt: k.ends_at!.toISOString() } : null,
        },
      ]);
    }
  }

  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    location: r.location,
    note: r.note,
    slotMinutes: r.slot_minutes,
    classId: r.class_id,
    className: r.class_name,
    organizer: { id: r.organizer_id, name: r.organizer_name },
    firstStart: iso(r.first_start),
    lastEnd: iso(r.last_end),
    total: r.total,
    booked: r.booked,
    freeAhead: r.free_ahead,
    canManage: user.role === "ADMIN" || r.organizer_id === user.id,
    myChildren: mine.get(r.id) ?? [],
  }));
}

/** Meetings still running or coming up (and those that ended in the last day), soonest first. */
export async function currentMeetings(user: CurrentUser): Promise<MeetingSummary[]> {
  return (await summaries(user, sql`true`)).filter((m) => !m.lastEnd || Date.parse(m.lastEnd) > Date.now() - 864e5);
}

/** One meeting with its slots, if this user may see it. */
export async function meetingDetail(user: CurrentUser, id: number): Promise<MeetingDetail | null> {
  if (!Number.isInteger(id) || id <= 0) return null;
  const [m] = await summaries(user, sql`m.id = ${id}`);
  if (!m) return null;

  const staff = user.role !== "PARENT";
  const mineIds = new Set(m.myChildren.map((c) => c.studentId));
  const slots = await sql<{ id: number; starts_at: Date; ends_at: Date; student_id: number | null; name: string | null; parents: string[] | null }[]>`
    select sl.id, sl.starts_at, sl.ends_at, sl.student_id, s.name,
           (select array_agg(pu.name order by pu.name) from parent_students ps join users pu on pu.id = ps.parent_id
             where ps.student_id = sl.student_id) as parents
    from meeting_slots sl left join students s on s.id = sl.student_id
    where sl.meeting_id = ${id}
    order by sl.starts_at`;

  const unbooked = staff
    ? await sql<{ studentId: number; name: string; parents: string[] | null }[]>`
        select s.id as "studentId", s.name,
               (select array_agg(pu.name order by pu.name) from parent_students ps join users pu on pu.id = ps.parent_id
                 where ps.student_id = s.id) as parents
        from students s
        where s.class_id = ${m.classId}
          and not exists (select 1 from meeting_slots sl where sl.meeting_id = ${id} and sl.student_id = s.id)
        order by s.name`
    : [];

  return {
    ...m,
    slots: slots.map((s) => {
      const mine = s.student_id !== null && mineIds.has(s.student_id);
      return {
        id: s.id,
        startsAt: s.starts_at.toISOString(),
        endsAt: s.ends_at.toISOString(),
        taken: s.student_id !== null,
        mine,
        student: s.student_id !== null && (staff || mine) ? { id: s.student_id, name: s.name!, parents: s.parents ?? [] } : null,
      };
    }),
    unbooked: unbooked.map((u) => ({ ...u, parents: u.parents ?? [] })),
  };
}

/** Parents: meetings where a child still needs a slot and free slots remain, or a booked slot is coming up. For the feed. */
export async function parentMeetingCards(user: CurrentUser): Promise<MeetingSummary[]> {
  if (user.role !== "PARENT") return [];
  const now = Date.now();
  return (await currentMeetings(user)).filter((m) =>
    m.myChildren.some((c) => (c.slot ? Date.parse(c.slot.endsAt) > now : m.freeAhead > 0)),
  );
}
