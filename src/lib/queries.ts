import "server-only";
import { sql } from "./db";
import type { CurrentUser, Role } from "./auth";

export type PostType = "UPDATE" | "ANNOUNCEMENT" | "EVENT";

export type ClassRow = { id: number; name: string };

export type CommentView = {
  id: number;
  body: string;
  createdAt: string;
  author: { id: number; name: string; role: Role };
};

export type PostView = {
  id: number;
  type: PostType;
  title: string | null;
  body: string;
  image: string | null;
  eventAt: string | null;
  eventLocation: string | null;
  pinned: boolean;
  createdAt: string;
  editedAt: string | null;
  author: { id: number; name: string; role: Role; title: string | null };
  classId: number | null;
  className: string | null;
  likeCount: number;
  likedByMe: boolean;
  comments: CommentView[];
};

const iso = (d: Date | null) => (d ? d.toISOString() : null);
const plain = <T,>(rows: readonly T[]): T[] => Array.from(rows);

/** Class ids whose posts this user can see; null means every class (admins). */
export async function visibleClassIds(user: CurrentUser): Promise<number[] | null> {
  if (user.role === "ADMIN") return null;
  const rows =
    user.role === "TEACHER"
      ? await sql<{ id: number }[]>`select class_id as id from teacher_classes where teacher_id = ${user.id}`
      : await sql<{ id: number }[]>`
          select distinct st.class_id as id from parent_students ps
          join students st on st.id = ps.student_id
          where ps.parent_id = ${user.id} and st.class_id is not null`;
  return rows.map((r) => r.id);
}

/**
 * SQL condition restricting `p` (posts) to what this user may see.
 * Synchronous on purpose: returning a query fragment from an async function would run it.
 */
function visibility(user: CurrentUser, ids: number[] | null) {
  return ids === null
    ? sql`p.school_id = ${user.schoolId}`
    : sql`p.school_id = ${user.schoolId} and (p.class_id is null or p.class_id = any(${ids}::int[]))`;
}

export async function canSeePost(user: CurrentUser, postId: number): Promise<boolean> {
  const rows = await sql`select 1 from posts p where p.id = ${postId} and ${visibility(user, await visibleClassIds(user))}`;
  return rows.length > 0;
}

/** Classes shown as feed filters for this user. */
export async function classesForUser(user: CurrentUser): Promise<ClassRow[]> {
  const ids = await visibleClassIds(user);
  if (ids === null) return listClasses(user.schoolId);
  if (!ids.length) return [];
  return plain(await sql<ClassRow[]>`select id, name from classes where id = any(${ids}::int[]) order by name`);
}

/** Classes this user may post to (admins: all; teachers: their own; parents: none). */
export async function postableClasses(user: CurrentUser): Promise<ClassRow[]> {
  return user.role === "PARENT" ? [] : classesForUser(user);
}

type PostRow = {
  id: number;
  type: PostType;
  title: string | null;
  body: string;
  image: string | null;
  event_at: Date | null;
  event_location: string | null;
  pinned: boolean;
  created_at: Date;
  edited_at: Date | null;
  author_id: number;
  author_name: string;
  author_role: Role;
  author_title: string | null;
  class_id: number | null;
  class_name: string | null;
  like_count: number;
  liked: boolean;
};

export async function getFeed(
  user: CurrentUser,
  filter: { type?: PostType; classId?: number; postId?: number } = {},
): Promise<PostView[]> {
  const rows = await sql<PostRow[]>`
    select p.id, p.type, p.title, p.body, p.image, p.event_at, p.event_location, p.pinned, p.created_at, p.edited_at,
           p.author_id, u.name as author_name, u.role as author_role, u.title as author_title,
           p.class_id, c.name as class_name,
           (select count(*)::int from post_likes l where l.post_id = p.id) as like_count,
           exists (select 1 from post_likes l where l.post_id = p.id and l.user_id = ${user.id}) as liked
    from posts p
    join users u on u.id = p.author_id
    left join classes c on c.id = p.class_id
    where ${visibility(user, await visibleClassIds(user))}
      ${filter.type ? sql`and p.type = ${filter.type}` : sql``}
      ${filter.classId ? sql`and p.class_id = ${filter.classId}` : sql``}
      ${filter.postId ? sql`and p.id = ${filter.postId}` : sql``}
    order by p.pinned desc, p.created_at desc
    limit 50`;

  const comments = await commentsFor(rows.map((r) => r.id));

  return rows.map((r) => ({
    id: r.id,
    type: r.type,
    title: r.title || null,
    body: r.body,
    image: r.image,
    eventAt: iso(r.event_at),
    eventLocation: r.event_location || null,
    pinned: r.pinned,
    createdAt: r.created_at.toISOString(),
    editedAt: iso(r.edited_at),
    author: { id: r.author_id, name: r.author_name, role: r.author_role, title: r.author_title || null },
    classId: r.class_id,
    className: r.class_name,
    likeCount: r.like_count,
    likedByMe: r.liked,
    comments: comments.get(r.id) ?? [],
  }));
}

async function commentsFor(postIds: number[]): Promise<Map<number, CommentView[]>> {
  const map = new Map<number, CommentView[]>();
  if (!postIds.length) return map;
  const rows = await sql<
    { id: number; post_id: number; body: string; created_at: Date; user_id: number; name: string; role: Role }[]
  >`
    select c.id, c.post_id, c.body, c.created_at, u.id as user_id, u.name, u.role
    from comments c join users u on u.id = c.user_id
    where c.post_id = any(${postIds}::int[])
    order by c.created_at asc`;
  for (const r of rows) {
    const list = map.get(r.post_id) ?? [];
    list.push({
      id: r.id,
      body: r.body,
      createdAt: r.created_at.toISOString(),
      author: { id: r.user_id, name: r.name, role: r.role },
    });
    map.set(r.post_id, list);
  }
  return map;
}

export type EventView = { id: number; title: string; eventAt: string; location: string | null; className: string | null };

export async function upcomingEvents(user: CurrentUser, limit = 5): Promise<EventView[]> {
  const rows = await sql<
    { id: number; title: string | null; body: string; event_at: Date; event_location: string | null; class_name: string | null }[]
  >`
    select p.id, p.title, p.body, p.event_at, p.event_location, c.name as class_name
    from posts p left join classes c on c.id = p.class_id
    where ${visibility(user, await visibleClassIds(user))} and p.type = 'EVENT' and p.event_at >= now()
    order by p.event_at asc limit ${limit}`;
  return rows.map((r) => ({
    id: r.id,
    title: r.title || r.body.slice(0, 60),
    eventAt: r.event_at.toISOString(),
    location: r.event_location || null,
    className: r.class_name,
  }));
}

/** Visible events split into upcoming (soonest first) and past (latest first). */
export async function eventTimeline(user: CurrentUser): Promise<{ upcoming: PostView[]; past: PostView[] }> {
  const now = Date.now();
  const events = (await getFeed(user, { type: "EVENT" })).filter((e) => e.eventAt);
  const t = (e: PostView) => Date.parse(e.eventAt!);
  return {
    upcoming: events.filter((e) => t(e) >= now).sort((a, b) => t(a) - t(b)),
    past: events.filter((e) => t(e) < now).sort((a, b) => t(b) - t(a)),
  };
}

export type ChildView = { id: number; name: string; className: string | null };

export async function childrenOf(parentId: number): Promise<ChildView[]> {
  return plain(await sql<ChildView[]>`
    select s.id, s.name, c.name as "className" from parent_students ps
    join students s on s.id = ps.student_id
    left join classes c on c.id = s.class_id
    where ps.parent_id = ${parentId} order by s.name`);
}

// ---------- Admin ----------

export type PersonView = {
  id: number;
  name: string;
  email: string;
  role: Role;
  title: string | null;
  links: string[]; // classes for teachers, children for parents
  invitePending: boolean;
  mustChangePassword: boolean;
};

export async function listPeople(schoolId: number): Promise<PersonView[]> {
  return plain(await sql<PersonView[]>`
    select u.id, u.name, u.email, u.role, u.title,
      case u.role
        when 'TEACHER' then coalesce((select array_agg(c.name order by c.name) from teacher_classes tc
                                      join classes c on c.id = tc.class_id where tc.teacher_id = u.id), '{}')
        when 'PARENT' then coalesce((select array_agg(s.name order by s.name) from parent_students ps
                                     join students s on s.id = ps.student_id where ps.parent_id = u.id), '{}')
        else '{}'
      end as links,
      exists (select 1 from password_tokens t where t.user_id = u.id and t.purpose = 'invite'
              and t.used_at is null and t.expires_at > now()) as "invitePending",
      u.must_change_password as "mustChangePassword"
    from users u
    where u.school_id = ${schoolId}
    order by u.role, u.name`);
}

export type ClassDetail = {
  id: number;
  name: string;
  teachers: string[];
  students: { id: number; name: string; parents: string[] }[];
};

export async function listClassesDetailed(schoolId: number): Promise<ClassDetail[]> {
  return plain(await sql<ClassDetail[]>`
    select c.id, c.name,
      coalesce((select array_agg(u.name order by u.name) from teacher_classes tc
                join users u on u.id = tc.teacher_id where tc.class_id = c.id), '{}') as teachers,
      coalesce((select json_agg(json_build_object(
                  'id', s.id,
                  'name', s.name,
                  'parents', coalesce((select array_agg(pu.name order by pu.name) from parent_students ps
                                       join users pu on pu.id = ps.parent_id where ps.student_id = s.id), '{}')
                ) order by s.name)
                from students s where s.class_id = c.id), '[]') as students
    from classes c
    where c.school_id = ${schoolId}
    order by c.name`);
}

export async function listStudents(schoolId: number): Promise<{ id: number; name: string; className: string | null }[]> {
  return plain(await sql`
    select s.id, s.name, c.name as "className" from students s left join classes c on c.id = s.class_id
    where s.school_id = ${schoolId} order by s.name`);
}

export async function listClasses(schoolId: number): Promise<ClassRow[]> {
  return plain(await sql<ClassRow[]>`select id, name from classes where school_id = ${schoolId} order by name`);
}

export async function schoolStats(schoolId: number) {
  const [s] = await sql<{ teachers: number; parents: number; students: number; classes: number }[]>`
    select
      (select count(*)::int from users where school_id = ${schoolId} and role = 'TEACHER') as teachers,
      (select count(*)::int from users where school_id = ${schoolId} and role = 'PARENT') as parents,
      (select count(*)::int from students where school_id = ${schoolId}) as students,
      (select count(*)::int from classes where school_id = ${schoolId}) as classes`;
  return s!;
}

// ---------- Post audience (notifications + read receipts) ----------

export type AudienceMember = { id: number; name: string; email: string; role: Role; notify: "all" | "important" | "none" };

/** Everyone who can see a post: the whole school, or for a class post its admins, teachers and parents. */
export async function postAudience(postId: number): Promise<AudienceMember[]> {
  return plain(await sql<AudienceMember[]>`
    with p as (select school_id, class_id from posts where id = ${postId})
    select u.id, u.name, u.email, u.role, u.notify
    from users u, p
    where u.school_id = p.school_id
      and (
        p.class_id is null
        or u.role = 'ADMIN'
        or (u.role = 'TEACHER' and exists (select 1 from teacher_classes tc where tc.teacher_id = u.id and tc.class_id = p.class_id))
        or (u.role = 'PARENT' and exists (select 1 from parent_students ps join students s on s.id = ps.student_id
                                          where ps.parent_id = u.id and s.class_id = p.class_id))
      )
    order by u.name`);
}

export type ReceiptView = {
  seen: { id: number; name: string; readAt: string }[];
  notSeen: { id: number; name: string }[];
  lastReminderAt: string | null;
};

/** Which parents in a post's audience have seen it. */
export async function postReceipts(postId: number): Promise<ReceiptView> {
  const parents = (await postAudience(postId)).filter((u) => u.role === "PARENT");
  const reads = await sql<{ user_id: number; read_at: Date }[]>`
    select user_id, read_at from post_reads where post_id = ${postId}`;
  const readAt = new Map(reads.map((r) => [r.user_id, r.read_at]));
  const [post] = await sql<{ last_reminder_at: Date | null }[]>`select last_reminder_at from posts where id = ${postId}`;
  return {
    seen: parents
      .filter((p) => readAt.has(p.id))
      .map((p) => ({ id: p.id, name: p.name, readAt: readAt.get(p.id)!.toISOString() }))
      .sort((a, b) => b.readAt.localeCompare(a.readAt)),
    notSeen: parents.filter((p) => !readAt.has(p.id)).map((p) => ({ id: p.id, name: p.name })),
    lastReminderAt: post?.last_reminder_at?.toISOString() ?? null,
  };
}

/** Parent read counts for many posts at once (for the feed). */
export async function receiptCounts(postIds: number[]): Promise<Map<number, { seen: number; total: number }>> {
  const map = new Map<number, { seen: number; total: number }>();
  if (!postIds.length) return map;
  const rows = await sql<{ post_id: number; total: number; seen: number }[]>`
    select p.id as post_id,
      count(distinct u.id)::int as total,
      count(distinct r.user_id)::int as seen
    from posts p
    join users u on u.school_id = p.school_id and u.role = 'PARENT'
      and (p.class_id is null or exists (
        select 1 from parent_students ps join students s on s.id = ps.student_id
        where ps.parent_id = u.id and s.class_id = p.class_id))
    left join post_reads r on r.post_id = p.id and r.user_id = u.id
    where p.id = any(${postIds}::int[])
    group by p.id`;
  for (const r of rows) map.set(r.post_id, { seen: r.seen, total: r.total });
  return map;
}
