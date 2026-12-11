"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { sql } from "./db";
import { getCurrentUser, requireUser } from "./auth";
import { appUrl, messageEmail, sendEmails } from "./email";
import { sendPush } from "./push";
import {
  canMessage,
  getConversation,
  getMessages,
  markConversationRead,
  MAX_MESSAGE_LENGTH,
  relationshipValid,
  unreadMessageCount,
  type MessageView,
} from "./messages";

/** Open (or create) the thread between me and `personId` about `studentId`. */
export async function startConversation(studentId: number, personId: number): Promise<{ id?: number; error?: string }> {
  const user = await requireUser(["TEACHER", "PARENT"]);
  const teacherId = user.role === "TEACHER" ? user.id : personId;
  const parentId = user.role === "PARENT" ? user.id : personId;
  if (!Number.isInteger(studentId) || !Number.isInteger(personId)) return { error: "Choose who to message." };
  if (!(await relationshipValid(teacherId, parentId, studentId))) {
    return { error: "You can only message teachers and parents of the same child." };
  }
  const [row] = await sql<{ id: number }[]>`
    insert into conversations (school_id, student_id, teacher_id, parent_id)
    values (${user.schoolId}, ${studentId}, ${teacherId}, ${parentId})
    on conflict (student_id, teacher_id, parent_id) do update set student_id = excluded.student_id
    returning id`;
  revalidatePath("/messages", "layout"); // show the new thread in the list straight away
  return { id: row!.id };
}

export async function sendMessage(
  conversationId: number,
  body: string,
): Promise<{ message?: MessageView; error?: string }> {
  const user = await requireUser(["TEACHER", "PARENT"]);
  const conv = await getConversation(user, conversationId);
  if (!conv) return { error: "Conversation not found." };
  if (!conv.open) return { error: "This conversation is closed, so new messages can't be sent." };
  const text = String(body ?? "").trim();
  if (!text) return { error: "Write a message first." };
  if (text.length > MAX_MESSAGE_LENGTH) return { error: `Messages can be up to ${MAX_MESSAGE_LENGTH.toLocaleString()} characters.` };

  // Email the other person only if they had caught up (so a burst of messages sends one email)
  // and aren't looking at the conversation right now.
  const theirRead = user.role === "TEACHER" ? sql`parent_read_at` : sql`teacher_read_at`;
  const [{ pending, active }] = await sql<{ pending: number; active: boolean }[]>`
    select
      (select count(*)::int from messages m where m.conversation_id = c.id and m.sender_id = ${user.id}
         and (c.${theirRead} is null or m.created_at > c.${theirRead})) as pending,
      coalesce(c.${theirRead} > now() - interval '2 minutes', false) as active
    from conversations c where c.id = ${conversationId}`;

  const [m] = await sql<{ id: number; created_at: Date }[]>`
    insert into messages (conversation_id, sender_id, body) values (${conversationId}, ${user.id}, ${text})
    returning id, created_at`;
  const myRead = user.role === "TEACHER" ? sql`teacher_read_at` : sql`parent_read_at`;
  await sql`update conversations set last_message_at = ${m!.created_at}, ${myRead} = ${m!.created_at} where id = ${conversationId}`;

  if (pending === 0 && !active) {
    const baseUrl = await appUrl();
    after(async () => {
      const [to] = await sql<{ email: string; name: string; notify: string }[]>`
        select email, name, notify from users where id = ${conv.other.id}`;
      if (!to || to.notify === "none") return;
      // Like the email, the notification leaves the message out: lock screens are easy to read over a shoulder.
      await sendPush([{
        userId: conv.other.id,
        payload: { title: user.name, body: `New message about ${conv.student.name}`, url: `/messages/${conversationId}`, tag: `conversation-${conversationId}` },
      }]);
      await sendEmails([
        messageEmail({
          to: to.email,
          toName: to.name,
          fromName: user.name,
          studentName: conv.student.name,
          schoolName: user.schoolName,
          schoolId: user.schoolId,
          link: `${baseUrl}/messages/${conversationId}`,
        }),
      ]);
    });
  }

  revalidatePath("/messages", "layout");
  return { message: { id: m!.id, senderId: user.id, body: text, createdAt: m!.created_at.toISOString() } };
}

/** Polled by an open thread: new messages since `afterId`, and when the other person last read it. */
export async function pollConversation(
  conversationId: number,
  afterId: number,
): Promise<{ messages: MessageView[]; otherReadAt: string | null; open: boolean } | null> {
  const user = await getCurrentUser();
  if (!user) return null;
  const conv = await getConversation(user, conversationId);
  if (!conv) return null;
  const messages = await getMessages(conversationId, afterId);
  // New messages shown now count as read; otherwise just note (at most once a minute) that the thread is open.
  await markConversationRead(user, conversationId, !messages.some((m) => m.senderId !== user.id));
  return { messages, otherReadAt: conv.otherReadAt, open: conv.open };
}

/** For the nav badge. */
export async function getUnreadMessageCount(): Promise<number> {
  const user = await getCurrentUser();
  if (!user || !canMessage(user)) return 0;
  return unreadMessageCount(user);
}
