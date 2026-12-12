import "server-only";
import crypto from "node:crypto";
import { sql } from "./db";
import type { Role } from "./auth";
import { validTimeZone } from "./format";
import { buildFeed, DEFAULT_EVENT_MINUTES, type FeedEntry } from "./calendar";
import { visibility, visibleClassIds } from "./queries";

export type Holiday = { id: number; name: string; startsOn: string; endsOn: string };

/** Holidays that haven't ended yet (or all of them), earliest first. */
export async function listHolidays(schoolId: number, opts: { upcoming?: boolean } = {}): Promise<Holiday[]> {
  const upcoming = opts.upcoming ?? true;
  const [school] = await sql<{ time_zone: string | null }[]>`select time_zone from schools where id = ${schoolId}`;
  const tz = validTimeZone(school?.time_zone) ?? "UTC";
  const rows = await sql<{ id: number; name: string; starts_on: string; ends_on: string }[]>`
    select id, name, to_char(starts_on, 'YYYY-MM-DD') as starts_on, to_char(ends_on, 'YYYY-MM-DD') as ends_on
    from holidays
    where school_id = ${schoolId} and (not ${upcoming} or ends_on >= (now() at time zone ${tz})::date)
    order by starts_on, id`;
  return rows.map((r) => ({ id: r.id, name: r.name, startsOn: r.starts_on, endsOn: r.ends_on }));
}

// ---------- Private feed address ----------

const newToken = () => crypto.randomBytes(24).toString("base64url");

/** This person's calendar token, made the first time they look. */
export async function calendarToken(userId: number): Promise<string> {
  const [row] = await sql<{ token: string }[]>`
    insert into calendar_feeds (user_id, token) values (${userId}, ${newToken()})
    on conflict (user_id) do update set user_id = excluded.user_id
    returning token`;
  return row!.token;
}

/** A new token: the old address stops working (for when it was shared by mistake). */
export async function resetCalendarToken(userId: number): Promise<string> {
  const token = newToken();
  await sql`
    insert into calendar_feeds (user_id, token) values (${userId}, ${token})
    on conflict (user_id) do update set token = excluded.token, created_at = now(), last_fetched_at = null`;
  return token;
}

/** The https address; calendar apps also accept it as webcal://. */
export const feedUrl = (baseUrl: string, token: string) => `${baseUrl}/calendar/${token}.ics`;

// ---------- The feed ----------

/** How far back and ahead the feed reaches. */
const PAST_DAYS = 60;
const AHEAD_DAYS = 550;

/** The whole calendar for the person this token belongs to, or null for an unknown token. */
export async function calendarFeed(token: string, baseUrl: string, host: string): Promise<string | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const [u] = await sql<{ id: number; role: Role; school_id: number; school_name: string; time_zone: string | null; seen_recently: boolean }[]>`
    select u.id, u.role, u.school_id, s.name as school_name, s.time_zone,
           coalesce(f.last_fetched_at > now() - interval '1 hour', false) as seen_recently
    from calendar_feeds f join users u on u.id = f.user_id join schools s on s.id = u.school_id
    where f.token = ${token}`;
  if (!u) return null;
  if (!u.seen_recently) {
    sql`update calendar_feeds set last_fetched_at = now() where user_id = ${u.id}`.catch(() => {});
  }

  const viewer = { id: u.id, role: u.role, schoolId: u.school_id };
  const tz = validTimeZone(u.time_zone) ?? "UTC";
  const from = new Date(Date.now() - PAST_DAYS * 864e5);
  const until = new Date(Date.now() + AHEAD_DAYS * 864e5);
  const ids = await visibleClassIds(viewer);

  const [events, holidays, slots] = await Promise.all([
    sql<{ id: number; title: string | null; body: string; event_at: Date; event_end_at: Date | null; event_location: string | null; class_name: string | null; created_at: Date; edited_at: Date | null }[]>`
      select p.id, p.title, p.body, p.event_at, p.event_end_at, p.event_location, c.name as class_name, p.created_at, p.edited_at
      from posts p left join classes c on c.id = p.class_id
      where ${visibility(viewer, ids)} and p.type = 'EVENT' and p.event_at between ${from} and ${until}
      order by p.event_at`,
    sql<{ id: number; name: string; starts_on: string; ends_on: string; created_at: Date }[]>`
      select id, name, to_char(starts_on, 'YYYY-MM-DD') as starts_on, to_char(ends_on, 'YYYY-MM-DD') as ends_on, created_at
      from holidays where school_id = ${u.school_id} and ends_on >= ${from}::date and starts_on <= ${until}::date
      order by starts_on`,
    // Booked meeting times: a parent's own children, or the meetings a teacher runs.
    u.role === "PARENT"
      ? sql<{ id: number; meeting_id: number; title: string; location: string | null; starts_at: Date; ends_at: Date; child: string; organizer: string }[]>`
          select sl.id, m.id as meeting_id, m.title, m.location, sl.starts_at, sl.ends_at, st.name as child, o.name as organizer
          from meeting_slots sl join meetings m on m.id = sl.meeting_id join students st on st.id = sl.student_id
          join users o on o.id = m.organizer_id
          where m.school_id = ${u.school_id} and sl.starts_at > ${from}
            and sl.student_id in (select student_id from parent_students where parent_id = ${u.id})`
      : sql<{ id: number; meeting_id: number; title: string; location: string | null; starts_at: Date; ends_at: Date; child: string; organizer: string }[]>`
          select sl.id, m.id as meeting_id, m.title, m.location, sl.starts_at, sl.ends_at, st.name as child, o.name as organizer
          from meeting_slots sl join meetings m on m.id = sl.meeting_id join students st on st.id = sl.student_id
          join users o on o.id = m.organizer_id
          where m.school_id = ${u.school_id} and sl.starts_at > ${from} and m.organizer_id = ${u.id}`,
  ]);

  const entries: FeedEntry[] = [
    ...events.map((e): FeedEntry => {
      const start = e.event_at;
      const url = `${baseUrl}/posts/${e.id}`;
      return {
        uid: `event-${e.id}`,
        title: e.title || e.body.slice(0, 60),
        description: `${e.body}\n\n${e.class_name ?? "Whole school"} · ${u.school_name} on SchoolsOS: ${url}`,
        location: e.event_location,
        url,
        start: start.toISOString(),
        end: (e.event_end_at ?? new Date(start.getTime() + DEFAULT_EVENT_MINUTES * 60_000)).toISOString(),
        updated: (e.edited_at ?? e.created_at).toISOString(),
      };
    }),
    ...holidays.map((h): FeedEntry => ({
      uid: `holiday-${h.id}`,
      title: `${h.name} (school closed)`,
      description: `${u.school_name} is closed.`,
      allDay: { from: h.starts_on, to: h.ends_on },
      updated: h.created_at.toISOString(),
    })),
    ...slots.map((s): FeedEntry => {
      const url = `${baseUrl}/meetings/${s.meeting_id}`;
      return {
        uid: `meeting-slot-${s.id}`,
        title: u.role === "PARENT" ? `Meeting with ${s.organizer} about ${s.child}` : `${s.title}: ${s.child}`,
        description: `${s.title}\n\n${url}`,
        location: s.location,
        url,
        start: s.starts_at.toISOString(),
        end: s.ends_at.toISOString(),
      };
    }),
  ];

  return buildFeed(entries, {
    name: u.school_name,
    description: `Events and holidays at ${u.school_name}, from SchoolsOS.`,
    timeZone: tz,
    host,
  });
}
