import "server-only";
import { sql } from "./db";
import type { CurrentUser, Role } from "./auth";
import type { Reaction, ReactionSummary } from "./reactions";

export type PostType = "UPDATE" | "ANNOUNCEMENT" | "EVENT" | "PERMISSION" | "POLL";

export type PollView = {
  multi: boolean;
  closesAt: string | null;
  closed: boolean;
  /** Vote counts are null until the viewer may see results: once they've voted, the poll has closed, or they run it. */
  options: { id: number; label: string; votes: number | null }[];
  /** Option ids the viewer picked. */
  mine: number[];
  /** People who have voted; null while results are hidden. */
  voters: number | null;
  /** Everyone who can see it, except its author, while it's open. */
  canVote: boolean;
  /** Its author and admins: see results and who voted, and can close or reopen it. */
  canManage: boolean;
};
export type ConsentAnswer = "yes" | "no";
export type RsvpStatus = "going" | "not_going";
export type RsvpSummary = { going: number; notGoing: number; mine: RsvpStatus | null; closed: boolean };

/** One of the viewer's children on a permission slip. */
export type ConsentChild = {
  studentId: number;
  name: string;
  className: string | null;
  answer: ConsentAnswer | null;
  answeredBy: string | null;
  answeredByMe: boolean;
  answeredAt: string | null;
};

export type ConsentView = {
  respondBy: string | null;
  /** Past the reply-by date: answers are locked. */
  closed: boolean;
  /** Parents: their children this slip is about. */
  children: ConsentChild[];
  /** Staff who may see responses: counts across every child the slip covers. */
  summary: { yes: number; no: number; total: number } | null;
};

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
  /** Optional end; without it calendars show an hour. */
  eventEndAt: string | null;
  eventLocation: string | null;
  pinned: boolean;
  createdAt: string;
  editedAt: string | null;
  author: { id: number; name: string; role: Role; title: string | null };
  classId: number | null;
  className: string | null;
  reactions: ReactionSummary;
  comments: CommentView[];
  /** Events only. */
  rsvp: RsvpSummary | null;
  /** Posts that ask parents for permission: slips, and events that ask. */
  consent: ConsentView | null;
  /** Polls only. */
  poll: PollView | null;
  /** IANA zone the post was written in; dates are shown in it. */
  timeZone: string | null;
};

const iso = (d: Date | null) => (d ? d.toISOString() : null);
const plain = <T,>(rows: readonly T[]): T[] => Array.from(rows);

/** Class ids whose posts this user can see; null means every class (admins). */
export async function visibleClassIds(user: Pick<CurrentUser, "id" | "role">): Promise<number[] | null> {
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
export function visibility(user: Pick<CurrentUser, "schoolId">, ids: number[] | null) {
  // created_at is the publish time: scheduled posts stay hidden until then.
  return ids === null
    ? sql`p.school_id = ${user.schoolId} and p.created_at <= now()`
    : sql`p.school_id = ${user.schoolId} and p.created_at <= now() and (p.class_id is null or p.class_id = any(${ids}::int[]))`;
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
  event_end_at: Date | null;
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
  reaction_counts: Partial<Record<Reaction, number>> | null;
  my_reaction: Reaction | null;
  respond_by: Date | null;
  needs_consent: boolean;
  time_zone: string | null;
  rsvp_going: number;
  rsvp_not_going: number;
  my_rsvp: RsvpStatus | null;
  poll_multi: boolean;
  poll_closes_at: Date | null;
};

export async function getFeed(
  user: CurrentUser,
  filter: { type?: PostType; classId?: number; postId?: number } = {},
): Promise<PostView[]> {
  const classIds = await visibleClassIds(user);
  const rows = await sql<PostRow[]>`
    select p.id, p.type, p.title, p.body, p.image, p.event_at, p.event_end_at, p.event_location, p.pinned, p.created_at, p.edited_at,
           p.respond_by, p.needs_consent, p.time_zone, p.poll_multi, p.poll_closes_at,
           p.author_id, u.name as author_name, u.role as author_role, u.title as author_title,
           p.class_id, c.name as class_name,
           (select json_object_agg(x.reaction, x.n) from (
              select reaction, count(*)::int as n from post_reactions pr where pr.post_id = p.id group by reaction
            ) x) as reaction_counts,
           (select pr.reaction from post_reactions pr where pr.post_id = p.id and pr.user_id = ${user.id}) as my_reaction,
           (select count(*)::int from event_rsvps r where r.post_id = p.id and r.status = 'going') as rsvp_going,
           (select count(*)::int from event_rsvps r where r.post_id = p.id and r.status = 'not_going') as rsvp_not_going,
           (select r.status from event_rsvps r where r.post_id = p.id and r.user_id = ${user.id}) as my_rsvp
    from posts p
    join users u on u.id = p.author_id
    left join classes c on c.id = p.class_id
    where ${visibility(user, classIds)}
      ${filter.type ? sql`and p.type = ${filter.type}` : sql``}
      ${filter.classId ? sql`and p.class_id = ${filter.classId}` : sql``}
      ${filter.postId ? sql`and p.id = ${filter.postId}` : sql``}
    order by p.pinned desc, p.created_at desc
    limit 50`;

  const [comments, consent, polls] = await Promise.all([
    commentsFor(rows.map((r) => r.id)),
    consentFor(user, classIds, rows.filter((r) => r.needs_consent)),
    pollsFor(user, rows.filter((r) => r.type === "POLL")),
  ]);

  return rows.map((r) => ({
    id: r.id,
    type: r.type,
    title: r.title || null,
    body: r.body,
    image: r.image,
    eventAt: iso(r.event_at),
    eventEndAt: iso(r.event_end_at),
    eventLocation: r.event_location || null,
    pinned: r.pinned,
    createdAt: r.created_at.toISOString(),
    editedAt: iso(r.edited_at),
    author: { id: r.author_id, name: r.author_name, role: r.author_role, title: r.author_title || null },
    classId: r.class_id,
    className: r.class_name,
    reactions: {
      counts: r.reaction_counts ?? {},
      total: Object.values(r.reaction_counts ?? {}).reduce((a, b) => a + b, 0),
      mine: r.my_reaction,
    },
    comments: comments.get(r.id) ?? [],
    rsvp:
      r.type === "EVENT"
        ? { going: r.rsvp_going, notGoing: r.rsvp_not_going, mine: r.my_rsvp, closed: !!r.event_at && r.event_at.getTime() < Date.now() }
        : null,
    consent: consent.get(r.id) ?? null,
    poll: polls.get(r.id) ?? null,
    timeZone: r.time_zone,
  }));
}

// ---------- Quick polls ----------

/** Polls as this user sees them. Pass posts the user can see. */
export async function pollsFor(
  user: CurrentUser,
  posts: { id: number; author_id: number; poll_multi: boolean; poll_closes_at: Date | null }[],
): Promise<Map<number, PollView>> {
  const map = new Map<number, PollView>();
  if (!posts.length) return map;
  const ids = posts.map((p) => p.id);
  const [options, mine, voters] = await Promise.all([
    sql<{ id: number; post_id: number; label: string; votes: number }[]>`
      select o.id, o.post_id, o.label, (select count(*)::int from poll_votes v where v.option_id = o.id) as votes
      from poll_options o where o.post_id = any(${ids}::int[]) order by o.post_id, o.position`,
    sql<{ post_id: number; option_id: number }[]>`
      select post_id, option_id from poll_votes where post_id = any(${ids}::int[]) and user_id = ${user.id}`,
    sql<{ post_id: number; n: number }[]>`
      select post_id, count(distinct user_id)::int as n from poll_votes where post_id = any(${ids}::int[]) group by post_id`,
  ]);
  const now = Date.now();
  for (const p of posts) {
    const myVotes = mine.filter((m) => m.post_id === p.id).map((m) => m.option_id);
    const closed = !!p.poll_closes_at && p.poll_closes_at.getTime() <= now;
    const canManage = user.role === "ADMIN" || p.author_id === user.id;
    const showResults = canManage || closed || myVotes.length > 0;
    map.set(p.id, {
      multi: p.poll_multi,
      closesAt: iso(p.poll_closes_at),
      closed,
      options: options.filter((o) => o.post_id === p.id).map((o) => ({ id: o.id, label: o.label, votes: showResults ? o.votes : null })),
      mine: myVotes,
      voters: showResults ? (voters.find((v) => v.post_id === p.id)?.n ?? 0) : null,
      canVote: !closed && p.author_id !== user.id,
      canManage,
    });
  }
  return map;
}

export type PollDetails = {
  options: { id: number; label: string; voters: { id: number; name: string; role: Role }[] }[];
  /** Parents who can see the poll but haven't voted. */
  noVote: { id: number; name: string }[];
};

/** Who picked what. Check the viewer may manage the poll before calling. */
export async function pollDetails(postId: number): Promise<PollDetails> {
  const [options, votes] = await Promise.all([
    sql<{ id: number; label: string }[]>`select id, label from poll_options where post_id = ${postId} order by position`,
    sql<{ option_id: number; id: number; name: string; role: Role }[]>`
      select v.option_id, u.id, u.name, u.role from poll_votes v join users u on u.id = v.user_id
      where v.post_id = ${postId} order by u.name`,
  ]);
  const voted = new Set(votes.map((v) => v.id));
  const parents = (await postAudience(postId)).filter((u) => u.role === "PARENT" && !voted.has(u.id));
  return {
    options: options.map((o) => ({
      id: o.id, label: o.label,
      voters: votes.filter((v) => v.option_id === o.id).map(({ id, name, role }) => ({ id, name, role })),
    })),
    noVote: parents.map(({ id, name }) => ({ id, name })),
  };
}

/** Whether this user may see who has answered a permission slip: admins, its author, and teachers of its class. */
export function canSeeConsent(
  user: CurrentUser,
  post: { author_id: number; class_id: number | null },
  teacherClassIds: number[] | null,
): boolean {
  if (user.role === "ADMIN" || post.author_id === user.id) return true;
  return user.role === "TEACHER" && post.class_id !== null && !!teacherClassIds?.includes(post.class_id);
}

/** Students a permission slip covers: its class, or the whole school. */
// Expects the posts table aliased as "p". A fresh fragment each call; never await it.
const slipStudents = () => sql`join students s on s.school_id = p.school_id and (p.class_id is null or s.class_id = p.class_id)`;

async function consentFor(
  user: CurrentUser,
  classIds: number[] | null,
  posts: { id: number; author_id: number; class_id: number | null; respond_by: Date | null }[],
): Promise<Map<number, ConsentView>> {
  const map = new Map<number, ConsentView>();
  if (!posts.length) return map;
  const now = Date.now();
  for (const p of posts) {
    map.set(p.id, {
      respondBy: iso(p.respond_by),
      closed: !!p.respond_by && p.respond_by.getTime() < now,
      children: [],
      summary: null,
    });
  }

  if (user.role === "PARENT") {
    const rows = await sql<
      { post_id: number; student_id: number; name: string; class_name: string | null; answer: ConsentAnswer | null;
        answered_at: Date | null; parent_id: number | null; answered_by: string | null }[]
    >`
      select p.id as post_id, s.id as student_id, s.name, c.name as class_name,
             r.answer, r.answered_at, r.parent_id, u.name as answered_by
      from posts p
      ${slipStudents()}
      join parent_students ps on ps.student_id = s.id and ps.parent_id = ${user.id}
      left join classes c on c.id = s.class_id
      left join consent_responses r on r.post_id = p.id and r.student_id = s.id
      left join users u on u.id = r.parent_id
      where p.id = any(${posts.map((p) => p.id)}::int[])
      order by s.name`;
    for (const r of rows) {
      map.get(r.post_id)!.children.push({
        studentId: r.student_id,
        name: r.name,
        className: r.class_name,
        answer: r.answer,
        answeredBy: r.answered_by,
        answeredByMe: r.parent_id === user.id,
        answeredAt: iso(r.answered_at),
      });
    }
    return map;
  }

  const staffIds = posts.filter((p) => canSeeConsent(user, p, classIds)).map((p) => p.id);
  if (staffIds.length) {
    const counts = await sql<{ post_id: number; total: number; yes: number; no: number }[]>`
      select p.id as post_id, count(s.id)::int as total,
             count(r.student_id) filter (where r.answer = 'yes')::int as yes,
             count(r.student_id) filter (where r.answer = 'no')::int as no
      from posts p
      ${slipStudents()}
      left join consent_responses r on r.post_id = p.id and r.student_id = s.id
      where p.id = any(${staffIds}::int[])
      group by p.id`;
    for (const id of staffIds) map.get(id)!.summary = { yes: 0, no: 0, total: 0 };
    for (const c of counts) map.get(c.post_id)!.summary = { yes: c.yes, no: c.no, total: c.total };
  }
  return map;
}

export type ConsentDetails = {
  title: string;
  respondBy: string | null;
  wholeSchool: boolean;
  lastReminderAt: string | null;
  students: {
    id: number;
    name: string;
    registrationNumber: string;
    className: string | null;
    answer: ConsentAnswer | null;
    answeredBy: string | null;
    answeredAt: string | null;
    /** Linked parents; `seen` is whether they've opened the post. */
    parents: { id: number; name: string; email: string; seen: boolean }[];
  }[];
};

/** Every child a permission slip covers, with their answer and parents. Check access before calling. */
export async function consentDetails(postId: number): Promise<ConsentDetails | null> {
  const [post] = await sql<
    { title: string | null; body: string; respond_by: Date | null; class_id: number | null; consent_reminder_at: Date | null }[]
  >`select title, body, respond_by, class_id, consent_reminder_at from posts where id = ${postId} and needs_consent`;
  if (!post) return null;
  const students = await sql<ConsentDetails["students"]>`
    select s.id, s.name, s.registration_number as "registrationNumber", c.name as "className", r.answer, u.name as "answeredBy", r.answered_at as "answeredAt",
      coalesce((select json_agg(json_build_object(
                  'id', pu.id, 'name', pu.name, 'email', pu.email,
                  'seen', exists (select 1 from post_reads pr where pr.post_id = p.id and pr.user_id = pu.id)
                ) order by pu.name)
                from parent_students ps join users pu on pu.id = ps.parent_id where ps.student_id = s.id), '[]') as parents
    from posts p
    ${slipStudents()}
    left join classes c on c.id = s.class_id
    left join consent_responses r on r.post_id = p.id and r.student_id = s.id
    left join users u on u.id = r.parent_id
    where p.id = ${postId}
    order by c.name nulls last, s.name`;
  return {
    title: post.title || post.body.slice(0, 60),
    respondBy: iso(post.respond_by),
    wholeSchool: post.class_id === null,
    lastReminderAt: iso(post.consent_reminder_at),
    students: students.map((s) => ({ ...s, answeredAt: s.answeredAt ? new Date(s.answeredAt).toISOString() : null })),
  };
}

export type PendingConsent = { postId: number; title: string; respondBy: string | null; timeZone: string | null; children: string[] };

/** Open permission slips where this parent still has a child to answer for. */
export async function pendingConsents(parentId: number): Promise<PendingConsent[]> {
  const rows = await sql<
    { post_id: number; title: string | null; body: string; respond_by: Date | null; time_zone: string | null; child: string }[]
  >`
    select p.id as post_id, p.title, p.body, p.respond_by, p.time_zone, s.name as child
    from posts p
    ${slipStudents()}
    join parent_students ps on ps.student_id = s.id and ps.parent_id = ${parentId}
    left join consent_responses r on r.post_id = p.id and r.student_id = s.id
    where p.needs_consent and p.created_at <= now() and r.student_id is null and (p.respond_by is null or p.respond_by > now())
    order by p.respond_by asc nulls last, p.created_at desc, s.name`;
  const map = new Map<number, PendingConsent>();
  for (const r of rows) {
    const item = map.get(r.post_id) ?? {
      postId: r.post_id, title: r.title || r.body.slice(0, 60), respondBy: iso(r.respond_by), timeZone: r.time_zone, children: [],
    };
    item.children.push(r.child);
    map.set(r.post_id, item);
  }
  return [...map.values()];
}

export type Reactor = { id: number; name: string; role: Role; reaction: Reaction };

/** Who reacted to a post, newest first. Check the viewer can see the post before calling. */
export async function reactionsFor(postId: number): Promise<Reactor[]> {
  return plain(await sql<Reactor[]>`
    select u.id, u.name, u.role, pr.reaction from post_reactions pr join users u on u.id = pr.user_id
    where pr.post_id = ${postId} order by pr.created_at desc`);
}

export type ScheduledPost = {
  id: number;
  type: PostType;
  title: string | null;
  body: string;
  image: string | null;
  publishAt: string;
  timeZone: string | null;
  className: string | null;
  author: { id: number; name: string };
  /** For the edit dialog. */
  eventAt: string | null;
  eventEndAt: string | null;
  eventLocation: string | null;
  respondBy: string | null;
  needsConsent: boolean;
};

/** Posts waiting to go live: a teacher's own, or for admins the whole school's. Soonest first. */
export async function scheduledPosts(user: CurrentUser): Promise<ScheduledPost[]> {
  if (user.role === "PARENT") return [];
  const rows = await sql<
    { id: number; type: PostType; title: string | null; body: string; image: string | null; created_at: Date;
      time_zone: string | null; class_name: string | null; author_id: number; author_name: string;
      event_at: Date | null; event_end_at: Date | null; event_location: string | null; respond_by: Date | null; needs_consent: boolean }[]
  >`
    select p.id, p.type, p.title, p.body, p.image, p.created_at, p.time_zone, c.name as class_name,
           p.author_id, u.name as author_name, p.event_at, p.event_end_at, p.event_location, p.respond_by, p.needs_consent
    from posts p join users u on u.id = p.author_id left join classes c on c.id = p.class_id
    where p.school_id = ${user.schoolId} and p.created_at > now()
      ${user.role === "ADMIN" ? sql`` : sql`and p.author_id = ${user.id}`}
    order by p.created_at asc`;
  return rows.map((r) => ({
    id: r.id,
    type: r.type,
    title: r.title || null,
    body: r.body,
    image: r.image,
    publishAt: r.created_at.toISOString(),
    timeZone: r.time_zone,
    className: r.class_name,
    author: { id: r.author_id, name: r.author_name },
    eventAt: iso(r.event_at),
    eventEndAt: iso(r.event_end_at),
    eventLocation: r.event_location || null,
    respondBy: iso(r.respond_by),
    needsConsent: r.needs_consent,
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

export type EventView = { id: number; title: string; eventAt: string; eventEndAt: string | null; location: string | null; className: string | null; timeZone: string | null };

export async function upcomingEvents(user: CurrentUser, limit = 5): Promise<EventView[]> {
  const rows = await sql<
    { id: number; title: string | null; body: string; event_at: Date; event_end_at: Date | null; event_location: string | null; class_name: string | null; time_zone: string | null }[]
  >`
    select p.id, p.title, p.body, p.event_at, p.event_end_at, p.event_location, c.name as class_name, p.time_zone
    from posts p left join classes c on c.id = p.class_id
    where ${visibility(user, await visibleClassIds(user))} and p.type = 'EVENT' and coalesce(p.event_end_at, p.event_at) >= now()
    order by p.event_at asc limit ${limit}`;
  return rows.map((r) => ({
    id: r.id,
    title: r.title || r.body.slice(0, 60),
    eventAt: r.event_at.toISOString(),
    eventEndAt: r.event_end_at?.toISOString() ?? null,
    location: r.event_location || null,
    className: r.class_name,
    timeZone: r.time_zone,
  }));
}

/** Visible events split into upcoming (soonest first; still on counts as upcoming) and past (latest first). */
export async function eventTimeline(user: CurrentUser): Promise<{ upcoming: PostView[]; past: PostView[] }> {
  const now = Date.now();
  const events = (await getFeed(user, { type: "EVENT" })).filter((e) => e.eventAt);
  const t = (e: PostView) => Date.parse(e.eventAt!);
  const over = (e: PostView) => Date.parse(e.eventEndAt ?? e.eventAt!) < now;
  return {
    upcoming: events.filter((e) => !over(e)).sort((a, b) => t(a) - t(b)),
    past: events.filter(over).sort((a, b) => t(b) - t(a)),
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
  /** Teachers: the classes they teach. Parents: their children. For editing. */
  classIds: number[];
  studentIds: number[];
  invitePending: boolean;
  mustChangePassword: boolean;
  neverSignedIn: boolean;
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
      coalesce((select array_agg(tc.class_id) from teacher_classes tc where tc.teacher_id = u.id), '{}') as "classIds",
      coalesce((select array_agg(ps.student_id) from parent_students ps where ps.parent_id = u.id), '{}') as "studentIds",
      exists (select 1 from password_tokens t where t.user_id = u.id and t.purpose = 'invite'
              and t.used_at is null and t.expires_at > now()) as "invitePending",
      u.must_change_password as "mustChangePassword",
      u.last_seen_at is null as "neverSignedIn"
    from users u
    where u.school_id = ${schoolId}
    order by u.role, u.name`);
}

export type StudentDetail = {
  id: number;
  name: string;
  registrationNumber: string;
  classId: number | null;
  /** Parent names, for display. */
  parents: string[];
  /** Parent account ids, for choosing (no particular order). */
  parentIds: number[];
  /** Each parent's id and name together: use this whenever an action targets one parent. */
  parentAccounts: { id: number; name: string }[];
};

export type ClassDetail = {
  id: number;
  name: string;
  teachers: string[];
  teacherIds: number[];
  students: StudentDetail[];
};

// A fresh fragment each call: a student's details, expecting students aliased as "s".
const studentJson = () => sql`json_build_object(
  'id', s.id, 'name', s.name, 'registrationNumber', s.registration_number, 'classId', s.class_id,
  'parents', coalesce((select array_agg(pu.name order by pu.name, pu.id) from parent_students ps
                       join users pu on pu.id = ps.parent_id where ps.student_id = s.id), '{}'),
  'parentIds', coalesce((select array_agg(ps.parent_id) from parent_students ps where ps.student_id = s.id), '{}'),
  'parentAccounts', coalesce((select json_agg(json_build_object('id', pu.id, 'name', pu.name) order by pu.name, pu.id)
                              from parent_students ps join users pu on pu.id = ps.parent_id where ps.student_id = s.id), '[]'))`;

export type StudentFilter = { q: string; classId: number | null; show: "all" | "no-parent" | "no-class" };
export type StudentRow = StudentDetail & { className: string | null };
export const STUDENT_PAGE_SIZE = 200;

/**
 * Students matching a search (name or registration number) and filters, with counts for the filter tabs.
 * `onlyClasses`: limit everything to these classes (a teacher's own); null for the whole school (admins).
 */
export async function searchStudents(schoolId: number, f: StudentFilter, onlyClasses: number[] | null = null) {
  const everyClass = onlyClasses === null;
  const mine = onlyClasses ?? [];
  const like = `%${f.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const cls = f.classId ?? 0;
  const [counts] = await sql<{ all: number; noParent: number; noClass: number }[]>`
    select count(*)::int as all,
      count(*) filter (where not exists (select 1 from parent_students ps where ps.student_id = s.id))::int as "noParent",
      count(*) filter (where s.class_id is null)::int as "noClass"
    from students s where s.school_id = ${schoolId} and (${everyClass} or s.class_id = any(${mine}::int[]))`;
  const [row] = await sql<{ total: number; list: StudentRow[] | null }[]>`
    with m as (
      select s.* from students s
      where s.school_id = ${schoolId}
        and (${everyClass} or s.class_id = any(${mine}::int[]))
        and (${f.q} = '' or s.name ilike ${like} or s.registration_number ilike ${like})
        and (${cls} = 0 or s.class_id = ${cls})
        and (${f.show} <> 'no-parent' or not exists (select 1 from parent_students ps where ps.student_id = s.id))
        and (${f.show} <> 'no-class' or s.class_id is null)
    )
    select (select count(*) from m)::int as total,
      (select json_agg(x.j order by x.name, x.id) from (
         select s.id, s.name, ${studentJson()}::jsonb || jsonb_build_object('className', c.name) as j
         from m s left join classes c on c.id = s.class_id
         order by s.name, s.id limit ${STUDENT_PAGE_SIZE}
       ) x) as list`;
  return { counts: counts!, total: row!.total, students: row!.list ?? [] };
}

/** Students with no class (their class was deleted, or none was set). */
export async function studentsWithoutClass(schoolId: number): Promise<StudentDetail[]> {
  const [row] = await sql<{ list: StudentDetail[] | null }[]>`
    select json_agg(${studentJson()} order by s.name) as list from students s where s.school_id = ${schoolId} and s.class_id is null`;
  return row?.list ?? [];
}

export async function listClassesDetailed(schoolId: number): Promise<ClassDetail[]> {
  return plain(await sql<ClassDetail[]>`
    select c.id, c.name,
      coalesce((select array_agg(u.name order by u.name) from teacher_classes tc
                join users u on u.id = tc.teacher_id where tc.class_id = c.id), '{}') as teachers,
      coalesce((select array_agg(tc.teacher_id) from teacher_classes tc where tc.class_id = c.id), '{}') as "teacherIds",
      coalesce((select json_agg(${studentJson()} order by s.name)
                from students s where s.class_id = c.id), '[]') as students
    from classes c
    where c.school_id = ${schoolId}
    order by c.name`);
}

export async function listStudents(
  schoolId: number,
): Promise<{ id: number; name: string; registrationNumber: string; className: string | null }[]> {
  return plain(await sql`
    select s.id, s.name, s.registration_number as "registrationNumber", c.name as "className" from students s left join classes c on c.id = s.class_id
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

// ---------- Event RSVPs ----------

export type RsvpDetails = {
  going: { id: number; name: string; role: Role }[];
  notGoing: { id: number; name: string; role: Role }[];
  /** Parents who can see the event but haven't answered. */
  noReply: { id: number; name: string }[];
};

export async function rsvpDetails(postId: number): Promise<RsvpDetails> {
  const rows = await sql<{ id: number; name: string; role: Role; status: RsvpStatus }[]>`
    select u.id, u.name, u.role, r.status from event_rsvps r join users u on u.id = r.user_id
    where r.post_id = ${postId} order by u.name`;
  const answered = new Set(rows.map((r) => r.id));
  const parents = (await postAudience(postId)).filter((u) => u.role === "PARENT" && !answered.has(u.id));
  const pick = (s: RsvpStatus) => rows.filter((r) => r.status === s).map(({ id, name, role }) => ({ id, name, role }));
  return { going: pick("going"), notGoing: pick("not_going"), noReply: parents.map(({ id, name }) => ({ id, name })) };
}

// ---------- New school setup ----------

export type SetupProgress = { classes: number; students: number; teachers: number; parents: number; posts: number };

/** What a school has so far, for the admin's getting-started checklist. */
export async function setupProgress(schoolId: number): Promise<SetupProgress> {
  const [row] = await sql<SetupProgress[]>`
    select
      (select count(*)::int from classes where school_id = ${schoolId}) as classes,
      (select count(*)::int from students where school_id = ${schoolId}) as students,
      (select count(*)::int from users where school_id = ${schoolId} and role = 'TEACHER') as teachers,
      (select count(*)::int from users where school_id = ${schoolId} and role = 'PARENT') as parents,
      (select count(*)::int from posts where school_id = ${schoolId}) as posts`;
  return row;
}

// ---------- Parent engagement (admins) ----------

export const ENGAGEMENT_DAYS = 30;
/** Opening fewer than this share of the posts they could see counts as "rarely opens posts". */
export const RARELY_OPENS = 0.25;
/** Below this many posts there isn't enough to judge. */
const MIN_POSTS_TO_JUDGE = 3;

export type ParentFollowUp = "never" | "inactive" | "rarely" | null;

export type ParentEngagement = {
  id: number;
  name: string;
  email: string;
  children: { name: string; className: string | null }[];
  classIds: number[];
  lastSeenAt: string | null;
  /** Posts they could see in the last 30 days, and how many of those they opened (in the app or from an email). */
  recentPosts: number;
  opened: number;
  notify: "all" | "important" | "none";
  /** An unused, unexpired set-your-password link exists. */
  invitePending: boolean;
  lastInviteAt: string | null;
  followUp: ParentFollowUp;
};

/** Every parent in the school, with when they were last here and how many recent posts they opened. */
export async function parentEngagement(schoolId: number): Promise<ParentEngagement[]> {
  const rows = await sql<{
    id: number; name: string; email: string; last_seen_at: Date | null; notify: ParentEngagement["notify"];
    children: { name: string; className: string | null; classId: number | null }[] | null;
    recent_posts: number; opened: number; invite_pending: boolean; last_invite_at: Date | null;
  }[]>`
    with parents as (select id, name, email, last_seen_at, notify from users where school_id = ${schoolId} and role = 'PARENT'),
    recent as (
      select id, class_id from posts
      where school_id = ${schoolId} and created_at <= now() and created_at > now() - make_interval(days => ${ENGAGEMENT_DAYS})
    )
    select par.id, par.name, par.email, par.last_seen_at, par.notify,
      (select json_agg(json_build_object('name', s.name, 'className', c.name, 'classId', s.class_id) order by s.name)
         from parent_students ps join students s on s.id = ps.student_id left join classes c on c.id = s.class_id
         where ps.parent_id = par.id) as children,
      (select count(*)::int from recent r
         where r.class_id is null or r.class_id in (
           select s.class_id from parent_students ps join students s on s.id = ps.student_id where ps.parent_id = par.id)) as recent_posts,
      (select count(*)::int from recent r join post_reads pr on pr.post_id = r.id and pr.user_id = par.id
         where r.class_id is null or r.class_id in (
           select s.class_id from parent_students ps join students s on s.id = ps.student_id where ps.parent_id = par.id)) as opened,
      exists (select 1 from password_tokens t where t.user_id = par.id and t.purpose = 'invite'
              and t.used_at is null and t.expires_at > now()) as invite_pending,
      (select max(created_at) from password_tokens t where t.user_id = par.id and t.purpose = 'invite') as last_invite_at
    from parents par
    order by par.name`;

  const cutoff = Date.now() - ENGAGEMENT_DAYS * 864e5;
  return rows.map((r) => {
    const followUp: ParentFollowUp = !r.last_seen_at
      ? "never"
      : r.last_seen_at.getTime() < cutoff
        ? "inactive"
        : r.recent_posts >= MIN_POSTS_TO_JUDGE && r.opened / r.recent_posts < RARELY_OPENS
          ? "rarely"
          : null;
    const kids = r.children ?? [];
    return {
      id: r.id, name: r.name, email: r.email,
      children: kids.map(({ name, className }) => ({ name, className })),
      classIds: [...new Set(kids.map((k) => k.classId).filter((c): c is number => c !== null))],
      lastSeenAt: iso(r.last_seen_at),
      recentPosts: r.recent_posts, opened: r.opened, notify: r.notify,
      invitePending: r.invite_pending, lastInviteAt: iso(r.last_invite_at),
      followUp,
    };
  });
}
