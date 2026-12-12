import "server-only";
import { sql } from "./db";
import type { CurrentUser } from "./auth";

export const RANGES = [7, 30, 90] as const;
export type RangeDays = (typeof RANGES)[number];

/** One day of a series; `date` is YYYY-MM-DD in the school's time zone. */
export type DayPoint = { date: string; value: number; detail?: Record<string, number> };
/** Parents who could see something, and how many of them opened it. */
export type Reach = { audience: number; opened: number };

export type DashboardData = {
  days: RangeDays;
  /** Classes the viewer can narrow to (all for admins, their own for teachers). */
  classOptions: { id: number; name: string }[];
  classId: number | null;
  /** Teachers: open rates and post lists cover their own posts only. */
  ownPostsOnly: boolean;
  parents: { total: number; active: number; never: number };
  reach: Reach & { posts: number };
  prevReach: Reach & { posts: number };
  /** Parent conversations whose last message is from the parent (teachers only; admins can't see messages). */
  awaitingReply: number | null;
  activity: DayPoint[];
  away: DayPoint[];
  classRows: {
    id: number; name: string; students: number; withParent: number;
    parents: number; activeParents: number; audience: number; opened: number; absences: number;
  }[];
  recentPosts: { id: number; title: string; type: string; createdAt: string; audience: number; opened: number; reactions: number; comments: number }[];
  slips: { id: number; title: string; respondBy: string | null; total: number; answered: number }[];
  meetings: { id: number; title: string; className: string; firstStart: string; total: number; booked: number }[];
};

export function parseRange(v: string | undefined): RangeDays {
  const n = Number(v);
  return (RANGES as readonly number[]).includes(n) ? (n as RangeDays) : 30;
}

export async function dashboardData(user: CurrentUser, days: RangeDays, requestedClass: number | null): Promise<DashboardData> {
  const S = user.schoolId;
  const tz = user.schoolTimeZone;
  const teacher = user.role === "TEACHER";

  const classOptions = Array.from(
    teacher
      ? await sql<{ id: number; name: string }[]>`
          select c.id, c.name from classes c join teacher_classes tc on tc.class_id = c.id
          where tc.teacher_id = ${user.id} order by c.name`
      : await sql<{ id: number; name: string }[]>`select id, name from classes where school_id = ${S} order by name`,
  );
  const classId = requestedClass && classOptions.some((c) => c.id === requestedClass) ? requestedClass : null;
  // null = every student in the school (admins); otherwise these classes only.
  const scope: number[] | null = classId ? [classId] : teacher ? classOptions.map((c) => c.id) : null;
  const all = scope === null;
  const ids = scope ?? [];
  const author = teacher ? user.id : 0;

  const now = new Date();
  const from = new Date(now.getTime() - days * 864e5);
  const prevFrom = new Date(from.getTime() - days * 864e5);

  // Fresh fragments each call (postgres.js fragments can't be reused across queries).
  const students = () => sql`select id, class_id from students where school_id = ${S} and (${all} or class_id = any(${ids}::int[]))`;
  const parentClasses = () => sql`
    select distinct ps.parent_id, st.class_id from parent_students ps join (${students()}) st on st.id = ps.student_id`;
  const postsIn = (a: Date, b: Date) => sql`
    select id, class_id from posts
    where school_id = ${S} and created_at > ${a} and created_at <= ${b}
      and (class_id is null or ${all} or class_id = any(${ids}::int[]))
      and (${author} = 0 or author_id = ${author})`;

  async function reachBetween(a: Date, b: Date) {
    const [r] = await sql<{ posts: number; audience: number; opened: number }[]>`
      with wp as (${postsIn(a, b)}),
      pc as (${parentClasses()}),
      pairs as (select distinct wp.id as post_id, pc.parent_id from wp join pc on wp.class_id is null or pc.class_id = wp.class_id)
      select (select count(*) from wp)::int as posts, count(*)::int as audience, count(r.post_id)::int as opened
      from pairs left join post_reads r on r.post_id = pairs.post_id and r.user_id = pairs.parent_id`;
    return r!;
  }

  const dayList = () => sql`
    select d::date as d from generate_series(
      (now() at time zone ${tz})::date - ${days - 1}::int, (now() at time zone ${tz})::date, interval '1 day') d`;

  const [parents, reach, prevReach, activity, away, classRows, recentPosts, slips, meetings, awaiting] = await Promise.all([
    sql<{ total: number; active: number; never: number }[]>`
      select count(*)::int as total,
        count(*) filter (where last_seen_at > ${from})::int as active,
        count(*) filter (where last_seen_at is null)::int as never
      from users where id in (select parent_id from (${parentClasses()}) pc)`.then((r) => r[0]!),

    reachBetween(from, now),
    reachBetween(prevFrom, from),

    // Parents who did something (opened, reacted, commented, voted, answered, replied, messaged, reported) each day.
    sql<{ date: string; value: number }[]>`
      with sp as (select distinct parent_id from (${parentClasses()}) pc),
      ev as (
        select user_id as uid, read_at as at from post_reads where read_at > ${from}
        union all select user_id, created_at from comments where created_at > ${from}
        union all select user_id, created_at from post_reactions where created_at > ${from}
        union all select user_id, voted_at from poll_votes where voted_at > ${from}
        union all select user_id, updated_at from event_rsvps where updated_at > ${from}
        union all select parent_id, answered_at from consent_responses where answered_at > ${from} and parent_id is not null
        union all select sender_id, created_at from messages where created_at > ${from}
        union all select reported_by, created_at from absences where created_at > ${from} and reported_by is not null
      ),
      daily as (
        select (ev.at at time zone ${tz})::date as d, count(distinct ev.uid)::int as n
        from ev join sp on sp.parent_id = ev.uid group by 1
      )
      select to_char(days.d, 'YYYY-MM-DD') as date, coalesce(daily.n, 0) as value
      from (${dayList()}) days left join daily on daily.d = days.d order by days.d`,

    // Students away each day, by kind.
    sql<{ date: string; absent: number; late: number; early: number }[]>`
      select to_char(days.d, 'YYYY-MM-DD') as date,
        count(distinct a.student_id) filter (where a.kind = 'absent')::int as absent,
        count(distinct a.student_id) filter (where a.kind = 'late')::int as late,
        count(distinct a.student_id) filter (where a.kind = 'early')::int as early
      from (${dayList()}) days
      left join absences a on a.school_id = ${S} and a.start_date <= days.d and a.end_date >= days.d
        and a.student_id in (select id from (${students()}) st)
      group by days.d order by days.d`,

    sql<DashboardData["classRows"]>`
      with pr as (select ps.parent_id, s.class_id from parent_students ps join students s on s.id = ps.student_id where s.school_id = ${S}),
      wp as (${postsIn(from, now)})
      select c.id, c.name,
        (select count(*) from students s where s.class_id = c.id)::int as students,
        (select count(*) from students s where s.class_id = c.id
           and exists (select 1 from parent_students ps where ps.student_id = s.id))::int as "withParent",
        (select count(distinct pr.parent_id) from pr where pr.class_id = c.id)::int as parents,
        (select count(distinct pr.parent_id) from pr join users u on u.id = pr.parent_id
           where pr.class_id = c.id and u.last_seen_at > ${from})::int as "activeParents",
        coalesce(x.audience, 0) as audience, coalesce(x.opened, 0) as opened,
        (select count(*) from absences a join students s on s.id = a.student_id
           where s.class_id = c.id and a.created_at > ${from})::int as absences
      from classes c
      left join lateral (
        select count(*)::int as audience, count(r.post_id)::int as opened from (
          select distinct wp.id as post_id, pr.parent_id from wp join pr on pr.class_id = c.id
          where wp.class_id is null or wp.class_id = c.id
        ) pairs left join post_reads r on r.post_id = pairs.post_id and r.user_id = pairs.parent_id
      ) x on true
      where c.school_id = ${S} and (${all} or c.id = any(${ids}::int[]))
      order by c.name`,

    sql<DashboardData["recentPosts"]>`
      with pc as (${parentClasses()})
      select p.id, coalesce(nullif(p.title, ''), left(p.body, 80)) as title, p.type, p.created_at as "createdAt",
        x.audience, x.opened,
        (select count(*) from post_reactions pr where pr.post_id = p.id)::int as reactions,
        (select count(*) from comments cm where cm.post_id = p.id)::int as comments
      from (${postsIn(from, now)}) wp join posts p on p.id = wp.id
      cross join lateral (
        select count(*)::int as audience, count(r.post_id)::int as opened from (
          select distinct pc.parent_id from pc where p.class_id is null or pc.class_id = p.class_id
        ) a left join post_reads r on r.post_id = p.id and r.user_id = a.parent_id
      ) x
      order by p.created_at desc limit 8`,

    // Open permission slips: still taking answers, from the last 90 days.
    sql<DashboardData["slips"]>`
      select p.id, coalesce(nullif(p.title, ''), left(p.body, 80)) as title, p.respond_by as "respondBy",
        count(st.id)::int as total, count(cr.student_id)::int as answered
      from posts p
      join (${students()}) st on p.class_id is null or st.class_id = p.class_id
      left join consent_responses cr on cr.post_id = p.id and cr.student_id = st.id
      where p.school_id = ${S} and p.needs_consent and p.created_at <= now() and p.created_at > now() - interval '90 days'
        and (p.respond_by is null or p.respond_by > now())
        and (p.type <> 'EVENT' or p.respond_by is not null or p.event_at is null or p.event_at > now())
        and (p.class_id is null or ${all} or p.class_id = any(${ids}::int[]))
        and (${!teacher} or p.author_id = ${user.id} or p.class_id = any(${ids}::int[]))
      group by p.id
      order by p.respond_by nulls last, p.created_at desc limit 6`,

    sql<DashboardData["meetings"]>`
      select m.id, m.title, c.name as "className", min(sl.starts_at) as "firstStart",
        count(sl.id)::int as total, count(sl.student_id)::int as booked
      from meetings m join classes c on c.id = m.class_id join meeting_slots sl on sl.meeting_id = m.id
      where m.school_id = ${S} and (${all} or m.class_id = any(${ids}::int[]))
      group by m.id, c.name
      having max(sl.starts_at) > now()
      order by min(sl.starts_at) limit 4`,

    teacher
      ? sql<{ n: number }[]>`
          select count(*)::int as n from conversations c
          where c.teacher_id = ${user.id}
            and (select m.sender_id from messages m where m.conversation_id = c.id
                 order by m.created_at desc, m.id desc limit 1) <> ${user.id}`.then((r) => r[0]!.n)
      : Promise.resolve(null),
  ]);

  const iso = (d: Date | string | null) => (d ? new Date(d).toISOString() : null);
  return {
    days, classOptions, classId, ownPostsOnly: teacher,
    parents, reach, prevReach, awaitingReply: awaiting,
    activity: Array.from(activity),
    away: away.map((d) => ({ date: d.date, value: d.absent + d.late + d.early, detail: { absent: d.absent, late: d.late, early: d.early } })),
    classRows: Array.from(classRows),
    recentPosts: recentPosts.map((p) => ({ ...p, createdAt: iso(p.createdAt)! })),
    slips: slips.map((s) => ({ ...s, respondBy: iso(s.respondBy) })),
    meetings: meetings.map((m) => ({ ...m, firstStart: iso(m.firstStart)! })),
  };
}
