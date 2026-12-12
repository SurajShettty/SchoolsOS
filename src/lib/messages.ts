import "server-only";
import { sql } from "./db";
import type { CurrentUser, Role } from "./auth";
import { parseOfficeHours, type OfficeHours } from "./office-hours";

export const MAX_MESSAGE_LENGTH = 2000;
const THREAD_LIMIT = 200; // most recent messages loaded when a thread opens

export type MessageView = { id: number; senderId: number; body: string; createdAt: string };

export type ConversationSummary = {
  id: number;
  other: { id: number; name: string; role: Role; title: string | null };
  student: { id: number; name: string; className: string | null };
  lastMessage: { body: string; senderId: number; createdAt: string } | null;
  unread: number;
};

export type ConversationDetail = ConversationSummary & {
  /** Whether new messages can be sent (the teacher still teaches the child and the parent is still linked). */
  open: boolean;
  /** When the other person last read the thread; used for "Seen". */
  otherReadAt: string | null;
  /** The teacher's office hours, when the other person is a teacher who set them. */
  otherOfficeHours: OfficeHours | null;
};

/** Is this teacher teaching this student, and is this parent linked to them? */
export async function relationshipValid(teacherId: number, parentId: number, studentId: number): Promise<boolean> {
  const [row] = await sql<{ ok: boolean }[]>`
    select
      exists (select 1 from teacher_classes tc join students s on s.class_id = tc.class_id
              where tc.teacher_id = ${teacherId} and s.id = ${studentId})
      and exists (select 1 from parent_students ps where ps.parent_id = ${parentId} and ps.student_id = ${studentId})
      as ok`;
  return !!row?.ok;
}

/** Messaging is between teachers and parents only. */
// Admins are deliberately left out: private messages are only ever readable by the teacher and
// parent in them, and the app tells families so. Don't add an admin view without changing that promise.
export const canMessage = (user: CurrentUser) => user.role === "TEACHER" || user.role === "PARENT";

type SummaryRow = {
  id: number;
  other_id: number;
  other_name: string;
  other_role: Role;
  other_title: string | null;
  student_id: number;
  student_name: string;
  class_name: string | null;
  last_body: string | null;
  last_sender: number | null;
  last_at: Date | null;
  unread: number;
  open: boolean;
  other_read_at: Date | null;
  other_office_hours: unknown;
};

/** Conversations for a user (or one of them), newest activity first. */
async function conversationRows(user: CurrentUser, onlyId?: number) {
  const me = user.role === "TEACHER" ? sql`c.teacher_id` : sql`c.parent_id`;
  const them = user.role === "TEACHER" ? sql`c.parent_id` : sql`c.teacher_id`;
  const myRead = user.role === "TEACHER" ? sql`c.teacher_read_at` : sql`c.parent_read_at`;
  const theirRead = user.role === "TEACHER" ? sql`c.parent_read_at` : sql`c.teacher_read_at`;
  return sql<SummaryRow[]>`
    select c.id,
      o.id as other_id, o.name as other_name, o.role as other_role, o.title as other_title, o.office_hours as other_office_hours,
      s.id as student_id, s.name as student_name, cl.name as class_name,
      lm.body as last_body, lm.sender_id as last_sender, lm.created_at as last_at,
      (select count(*)::int from messages m
        where m.conversation_id = c.id and m.sender_id <> ${user.id}
          and (${myRead} is null or m.created_at > ${myRead})) as unread,
      (exists (select 1 from teacher_classes tc where tc.teacher_id = c.teacher_id and tc.class_id = s.class_id)
        and exists (select 1 from parent_students ps where ps.parent_id = c.parent_id and ps.student_id = c.student_id)) as open,
      ${theirRead} as other_read_at
    from conversations c
    join users o on o.id = ${them}
    join students s on s.id = c.student_id
    left join classes cl on cl.id = s.class_id
    left join lateral (
      select body, sender_id, created_at from messages m where m.conversation_id = c.id order by m.id desc limit 1
    ) lm on true
    where ${me} = ${user.id} and c.school_id = ${user.schoolId}
      ${onlyId ? sql`and c.id = ${onlyId}` : sql``}
    order by coalesce(c.last_message_at, c.created_at) desc`;
}

function toSummary(r: SummaryRow): ConversationDetail {
  return {
    id: r.id,
    other: { id: r.other_id, name: r.other_name, role: r.other_role, title: r.other_title || null },
    student: { id: r.student_id, name: r.student_name, className: r.class_name },
    lastMessage: r.last_body
      ? { body: r.last_body, senderId: r.last_sender!, createdAt: r.last_at!.toISOString() }
      : null,
    unread: r.unread,
    open: r.open,
    otherReadAt: r.other_read_at?.toISOString() ?? null,
    otherOfficeHours: r.other_role === "TEACHER" ? parseOfficeHours(r.other_office_hours) : null,
  };
}

export async function listConversations(user: CurrentUser): Promise<ConversationSummary[]> {
  if (!canMessage(user)) return [];
  return (await conversationRows(user)).map(toSummary);
}

/** A conversation the user takes part in, or null. This is the access check for every thread. */
export async function getConversation(user: CurrentUser, id: number): Promise<ConversationDetail | null> {
  if (!canMessage(user) || !Number.isInteger(id) || id <= 0) return null;
  const [row] = await conversationRows(user, id);
  return row ? toSummary(row) : null;
}

export async function getMessages(conversationId: number, afterId = 0): Promise<MessageView[]> {
  const rows = await sql<{ id: number; sender_id: number; body: string; created_at: Date }[]>`
    select * from (
      select id, sender_id, body, created_at from messages
      where conversation_id = ${conversationId} and id > ${afterId}
      order by id desc limit ${THREAD_LIMIT}
    ) recent order by id asc`;
  return rows.map((r) => ({ id: r.id, senderId: r.sender_id, body: r.body, createdAt: r.created_at.toISOString() }));
}

/**
 * Record that the user has the thread open. With `onlyIfStale`, skips the write if it was recorded in the
 * last minute (an open thread polls every few seconds).
 */
export async function markConversationRead(user: CurrentUser, conversationId: number, onlyIfStale = false) {
  if (onlyIfStale) {
    if (user.role === "TEACHER") {
      await sql`update conversations set teacher_read_at = now() where id = ${conversationId} and teacher_id = ${user.id}
                and (teacher_read_at is null or teacher_read_at < now() - interval '60 seconds')`;
    } else if (user.role === "PARENT") {
      await sql`update conversations set parent_read_at = now() where id = ${conversationId} and parent_id = ${user.id}
                and (parent_read_at is null or parent_read_at < now() - interval '60 seconds')`;
    }
    return;
  }
  if (user.role === "TEACHER") {
    await sql`update conversations set teacher_read_at = now() where id = ${conversationId} and teacher_id = ${user.id}`;
  } else if (user.role === "PARENT") {
    await sql`update conversations set parent_read_at = now() where id = ${conversationId} and parent_id = ${user.id}`;
  }
}

/** Total unread messages across a user's conversations (for the nav badge). */
export async function unreadMessageCount(user: CurrentUser): Promise<number> {
  if (!canMessage(user)) return 0;
  const me = user.role === "TEACHER" ? sql`c.teacher_id` : sql`c.parent_id`;
  const myRead = user.role === "TEACHER" ? sql`c.teacher_read_at` : sql`c.parent_read_at`;
  const [row] = await sql<{ n: number }[]>`
    select count(*)::int as n from messages m join conversations c on c.id = m.conversation_id
    where ${me} = ${user.id} and m.sender_id <> ${user.id} and (${myRead} is null or m.created_at > ${myRead})`;
  return row?.n ?? 0;
}

// ---------- Who can I message? ----------

export type ContactGroup = {
  student: { id: number; name: string; className: string | null };
  people: { id: number; name: string; title: string | null }[];
};

/**
 * Parents: each child with the teachers of the child's class.
 * Teachers: each student they teach with that student's parents.
 */
export async function messageContacts(user: CurrentUser): Promise<ContactGroup[]> {
  type Row = { student_id: number; student_name: string; class_name: string | null; person_id: number; person_name: string; person_title: string | null };
  const rows =
    user.role === "PARENT"
      ? await sql<Row[]>`
          select s.id as student_id, s.name as student_name, cl.name as class_name,
                 t.id as person_id, t.name as person_name, t.title as person_title
          from parent_students ps
          join students s on s.id = ps.student_id
          join classes cl on cl.id = s.class_id
          join teacher_classes tc on tc.class_id = s.class_id
          join users t on t.id = tc.teacher_id
          where ps.parent_id = ${user.id}
          order by s.name, t.name`
      : user.role === "TEACHER"
        ? await sql<Row[]>`
            select s.id as student_id, s.name as student_name, cl.name as class_name,
                   p.id as person_id, p.name as person_name, null as person_title
            from teacher_classes tc
            join classes cl on cl.id = tc.class_id
            join students s on s.class_id = tc.class_id
            join parent_students ps on ps.student_id = s.id
            join users p on p.id = ps.parent_id
            where tc.teacher_id = ${user.id}
            order by cl.name, s.name, p.name`
        : [];

  const groups = new Map<number, ContactGroup>();
  for (const r of rows) {
    const g = groups.get(r.student_id) ?? {
      student: { id: r.student_id, name: r.student_name, className: r.class_name },
      people: [],
    };
    if (!g.people.some((p) => p.id === r.person_id)) {
      g.people.push({ id: r.person_id, name: r.person_name, title: r.person_title || null });
    }
    groups.set(r.student_id, g);
  }
  return [...groups.values()];
}

export type SiblingThread = {
  student: { id: number; name: string; className: string | null };
  conversationId: number | null; // null: no conversation about this child yet
  unread: number;
};

/**
 * Every child this teacher and parent currently share (the teacher teaches the child's class and the parent
 * is linked to the child), with the thread about each, if there is one. Lets a thread switch between siblings.
 */
export async function sharedChildren(user: CurrentUser, conversation: ConversationDetail): Promise<SiblingThread[]> {
  if (!canMessage(user)) return [];
  const teacherId = user.role === "TEACHER" ? user.id : conversation.other.id;
  const parentId = user.role === "PARENT" ? user.id : conversation.other.id;
  const myRead = user.role === "TEACHER" ? sql`c.teacher_read_at` : sql`c.parent_read_at`;
  const rows = await sql<{ id: number; name: string; class_name: string | null; conversation_id: number | null; unread: number }[]>`
    select s.id, s.name, cl.name as class_name, c.id as conversation_id,
      coalesce((select count(*)::int from messages m
                where m.conversation_id = c.id and m.sender_id <> ${user.id}
                  and (${myRead} is null or m.created_at > ${myRead})), 0) as unread
    from parent_students ps
    join students s on s.id = ps.student_id
    left join classes cl on cl.id = s.class_id
    left join conversations c on c.student_id = s.id and c.teacher_id = ${teacherId} and c.parent_id = ${parentId}
    where ps.parent_id = ${parentId}
      and s.school_id = ${user.schoolId}
      and (
        exists (select 1 from teacher_classes tc where tc.teacher_id = ${teacherId} and tc.class_id = s.class_id)
        or s.id = ${conversation.student.id}  -- always include the current child, even if the thread is closed
      )
    order by s.name`;
  return rows.map((r) => ({
    student: { id: r.id, name: r.name, className: r.class_name },
    conversationId: r.conversation_id,
    unread: r.unread,
  }));
}
