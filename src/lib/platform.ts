import "server-only";
import { sql } from "./db";
import type { RangeDays } from "./dashboard";

/**
 * Numbers for the super admin, across every school. Counts and dates only: no post or message
 * content, no parent names or addresses. The one personal detail shown is each school's admin
 * contacts, so the platform team knows whom to call.
 */

export type DayPoint = { date: string; value: number };

export const SCHOOL_SORTS = { active: "Recently active", newest: "Newest", parents: "Most parents", name: "Name" } as const;
export type SchoolSort = keyof typeof SCHOOL_SORTS;
export const parseSort = (v: string | undefined): SchoolSort => (v && v in SCHOOL_SORTS ? (v as SchoolSort) : "active");

/** Days without anyone signing in before a school counts as quiet. */
export const QUIET_DAYS = 14;

export type SchoolRow = {
  id: number;
  name: string;
  createdAt: string;
  admins: number;
  teachers: number;
  parents: number;
  activeParents: number;
  neverParents: number;
  students: number;
  classes: number;
  posts: number;
  emailsSent: number;
  emailsFailed: number;
  lastActive: string | null;
};

const likePattern = (q: string) => `%${q.replace(/[\\%_]/g, (c) => "\\" + c)}%`;

/** Per-school counts. `from` bounds the "in this period" figures. */
function schoolRows(from: Date, opts: { q?: string; id?: number; sort?: SchoolSort }) {
  const q = (opts.q ?? "").trim();
  const id = opts.id ?? 0;
  const order = {
    active: sql`u.last_active desc nulls last, s.id desc`,
    newest: sql`s.created_at desc, s.id desc`,
    parents: sql`coalesce(u.parents, 0) desc, s.name`,
    name: sql`lower(s.name), s.id`,
  }[opts.sort ?? "active"];
  return sql<
    { id: number; name: string; created_at: Date; admins: number; teachers: number; parents: number; active_parents: number; never_parents: number; students: number; classes: number; posts: number; emails_sent: number; emails_failed: number; last_active: Date | null }[]
  >`
    with u as (
      select school_id,
        count(*) filter (where role = 'ADMIN')::int as admins,
        count(*) filter (where role = 'TEACHER')::int as teachers,
        count(*) filter (where role = 'PARENT')::int as parents,
        count(*) filter (where role = 'PARENT' and last_seen_at > ${from})::int as active_parents,
        count(*) filter (where role = 'PARENT' and last_seen_at is null)::int as never_parents,
        max(last_seen_at) as last_active
      from users group by school_id
    ),
    st as (select school_id, count(*)::int as n from students group by school_id),
    cl as (select school_id, count(*)::int as n from classes group by school_id),
    po as (select school_id, count(*)::int as n from posts where created_at > ${from} and created_at <= now() group by school_id),
    em as (
      select school_id, count(*) filter (where status = 'sent')::int as sent, count(*) filter (where status = 'failed')::int as failed
      from email_log where created_at > ${from} and school_id is not null group by school_id
    )
    select s.id, s.name, s.created_at,
      coalesce(u.admins, 0) as admins, coalesce(u.teachers, 0) as teachers, coalesce(u.parents, 0) as parents,
      coalesce(u.active_parents, 0) as active_parents, coalesce(u.never_parents, 0) as never_parents,
      coalesce(st.n, 0) as students, coalesce(cl.n, 0) as classes, coalesce(po.n, 0) as posts,
      coalesce(em.sent, 0) as emails_sent, coalesce(em.failed, 0) as emails_failed, u.last_active
    from schools s
    left join u on u.school_id = s.id
    left join st on st.school_id = s.id
    left join cl on cl.school_id = s.id
    left join po on po.school_id = s.id
    left join em on em.school_id = s.id
    where (${id} = 0 or s.id = ${id})
      and (${q} = '' or s.name ilike ${likePattern(q)})
    order by ${order}`.then((rows) =>
    rows.map(
      (r): SchoolRow => ({
        id: r.id,
        name: r.name,
        createdAt: r.created_at.toISOString(),
        admins: r.admins,
        teachers: r.teachers,
        parents: r.parents,
        activeParents: r.active_parents,
        neverParents: r.never_parents,
        students: r.students,
        classes: r.classes,
        posts: r.posts,
        emailsSent: r.emails_sent,
        emailsFailed: r.emails_failed,
        lastActive: r.last_active?.toISOString() ?? null,
      }),
    ),
  );
}

/** Distinct people who did something each day (UTC days), optionally in one school. */
function dailyActive(days: number, from: Date, schoolId: number, tz: string) {
  return sql<DayPoint[]>`
    with dl as (
      select d::date as d from generate_series((now() at time zone ${tz})::date - ${days - 1}::int, (now() at time zone ${tz})::date, interval '1 day') d
    ),
    ev as (
      select user_id as uid, read_at as at from post_reads where read_at > ${from}
      union all select author_id, created_at from posts where created_at > ${from} and created_at <= now()
      union all select user_id, created_at from comments where created_at > ${from}
      union all select user_id, created_at from post_reactions where created_at > ${from}
      union all select user_id, voted_at from poll_votes where voted_at > ${from}
      union all select user_id, updated_at from event_rsvps where updated_at > ${from}
      union all select parent_id, answered_at from consent_responses where answered_at > ${from} and parent_id is not null
      union all select sender_id, created_at from messages where created_at > ${from}
      union all select reported_by, created_at from absences where created_at > ${from} and reported_by is not null
    ),
    per as (
      select (ev.at at time zone ${tz})::date as d, count(distinct ev.uid)::int as n
      from ev join users u on u.id = ev.uid
      where ${schoolId} = 0 or u.school_id = ${schoolId}
      group by 1
    )
    select to_char(dl.d, 'YYYY-MM-DD') as date, coalesce(per.n, 0) as value
    from dl left join per on per.d = dl.d order by dl.d`.then((r) => Array.from(r));
}

/** Posts that went live each day. */
function dailyPosts(days: number, from: Date, schoolId: number, tz: string) {
  return sql<DayPoint[]>`
    with dl as (
      select d::date as d from generate_series((now() at time zone ${tz})::date - ${days - 1}::int, (now() at time zone ${tz})::date, interval '1 day') d
    ),
    per as (
      select (created_at at time zone ${tz})::date as d, count(*)::int as n from posts
      where created_at > ${from} and created_at <= now() and (${schoolId} = 0 or school_id = ${schoolId})
      group by 1
    )
    select to_char(dl.d, 'YYYY-MM-DD') as date, coalesce(per.n, 0) as value
    from dl left join per on per.d = dl.d order by dl.d`.then((r) => Array.from(r));
}

export type PlatformOverview = {
  schools: SchoolRow[];
  totals: {
    schools: number;
    newSchools: number;
    prevNewSchools: number;
    activeSchools: number;
    quietSchools: number;
    admins: number;
    teachers: number;
    parents: number;
    activeParents: number;
    students: number;
    posts: number;
    prevPosts: number;
    emailsSent: number;
    emailsFailed: number;
  };
  activity: DayPoint[];
  posts: DayPoint[];
  /** When these numbers were read, for "3 days ago" labels. */
  asOf: string;
};

export async function platformOverview(days: RangeDays, q: string, sort: SchoolSort): Promise<PlatformOverview> {
  const now = Date.now();
  const from = new Date(now - days * 864e5);
  const prevFrom = new Date(now - 2 * days * 864e5);
  const quietSince = new Date(now - QUIET_DAYS * 864e5);

  const [all, shown, prev, activity, posts] = await Promise.all([
    schoolRows(from, {}),
    q.trim() ? schoolRows(from, { q, sort }) : null,
    sql<{ new_schools: number; posts: number }[]>`
      select (select count(*) from schools where created_at > ${prevFrom} and created_at <= ${from})::int as new_schools,
             (select count(*) from posts where created_at > ${prevFrom} and created_at <= ${from})::int as posts`.then((r) => r[0]!),
    dailyActive(days, from, 0, "UTC"),
    dailyPosts(days, from, 0, "UTC"),
  ]);

  const sum = (k: keyof SchoolRow) => all.reduce((s, r) => s + (r[k] as number), 0);
  const sorted = shown ?? sortRows(all, sort);
  return {
    schools: sorted,
    totals: {
      schools: all.length,
      newSchools: all.filter((r) => new Date(r.createdAt) > from).length,
      prevNewSchools: prev.new_schools,
      activeSchools: all.filter((r) => r.lastActive && new Date(r.lastActive) > from).length,
      quietSchools: all.filter((r) => !r.lastActive || new Date(r.lastActive) <= quietSince).length,
      admins: sum("admins"),
      teachers: sum("teachers"),
      parents: sum("parents"),
      activeParents: sum("activeParents"),
      students: sum("students"),
      posts: sum("posts"),
      prevPosts: prev.posts,
      emailsSent: sum("emailsSent"),
      emailsFailed: sum("emailsFailed"),
    },
    activity,
    posts,
    asOf: new Date(now).toISOString(),
  };
}

function sortRows(rows: SchoolRow[], sort: SchoolSort): SchoolRow[] {
  const copy = [...rows];
  const t = (s: string | null) => (s ? new Date(s).getTime() : -Infinity);
  if (sort === "newest") copy.sort((a, b) => t(b.createdAt) - t(a.createdAt) || b.id - a.id);
  else if (sort === "parents") copy.sort((a, b) => b.parents - a.parents || a.name.localeCompare(b.name));
  else if (sort === "name") copy.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) || a.id - b.id);
  else copy.sort((a, b) => t(b.lastActive) - t(a.lastActive) || b.id - a.id);
  return copy;
}

/** What a school still has to do before parents get anything from SchoolsOS. */
export function setupSteps(r: SchoolRow) {
  return [
    { label: "Classes created", done: r.classes > 0 },
    { label: "Teachers added", done: r.teachers > 0 },
    { label: "Students added", done: r.students > 0 },
    { label: "Parents invited", done: r.parents > 0 },
    { label: "A parent signed in", done: r.parents > r.neverParents },
  ];
}

/** Hide the address in a delivery error, keeping only its domain. */
export const maskEmails = (s: string) =>
  s.replace(/[A-Za-z0-9._%+-]+@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g, (_, domain: string) => `•••@${domain}`);

export type SchoolDetail = {
  row: SchoolRow;
  tagline: string | null;
  timeZone: string;
  everPosted: boolean;
  admins: { id: number; name: string; email: string; title: string | null; lastSeen: string | null }[];
  activity: DayPoint[];
  posts: DayPoint[];
  emailKinds: { kind: string; sent: number; failed: number }[];
  failures: { id: number; kind: string; error: string; at: string }[];
  asOf: string;
};

export async function schoolDetail(id: number, days: RangeDays): Promise<SchoolDetail | null> {
  const from = new Date(Date.now() - days * 864e5);
  const [school] = await sql<{ tagline: string | null; time_zone: string | null; ever_posted: boolean }[]>`
    select tagline, time_zone, exists (select 1 from posts p where p.school_id = s.id and p.created_at <= now()) as ever_posted
    from schools s where id = ${id}`;
  if (!school) return null;
  let tz = school.time_zone || "UTC";
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
  } catch {
    tz = "UTC";
  }

  const [[row], admins, activity, posts, emailKinds, failures] = await Promise.all([
    schoolRows(from, { id }),
    sql<{ id: number; name: string; email: string; title: string | null; last_seen_at: Date | null }[]>`
      select id, name, email, title, last_seen_at from users where school_id = ${id} and role = 'ADMIN' order by name, id`,
    dailyActive(days, from, id, tz),
    dailyPosts(days, from, id, tz),
    sql<{ kind: string; sent: number; failed: number }[]>`
      select kind, count(*) filter (where status = 'sent')::int as sent, count(*) filter (where status = 'failed')::int as failed
      from email_log where school_id = ${id} and created_at > ${from} group by kind order by count(*) desc, kind`,
    sql<{ id: number; kind: string; error: string | null; created_at: Date }[]>`
      select id, kind, error, created_at from email_log
      where school_id = ${id} and status = 'failed' and created_at > ${from} order by created_at desc, id desc limit 10`,
  ]);
  if (!row) return null;

  return {
    row,
    tagline: school.tagline,
    timeZone: tz,
    everPosted: school.ever_posted,
    admins: admins.map((a) => ({ id: a.id, name: a.name, email: a.email, title: a.title, lastSeen: a.last_seen_at?.toISOString() ?? null })),
    activity,
    posts,
    emailKinds: Array.from(emailKinds),
    failures: failures.map((f) => ({ id: f.id, kind: f.kind, error: maskEmails(f.error ?? "Unknown error").slice(0, 300), at: f.created_at.toISOString() })),
    asOf: new Date().toISOString(),
  };
}
