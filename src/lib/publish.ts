import "server-only";
import { sql } from "./db";
import { postAudience, type PostType } from "./queries";
import { postEmail, sendEmails, type PostEmailInfo } from "./email";
import { postPush, sendPush } from "./push";

/** For each parent, their children a post asking for permission covers (only those still without an answer, if `onlyAwaiting`). */
export async function slipChildrenByParent(postId: number, onlyAwaiting = false): Promise<Map<number, string[]>> {
  const rows = await sql<{ parent_id: number; name: string }[]>`
    select ps.parent_id, s.name
    from posts p
    join students s on s.school_id = p.school_id and (p.class_id is null or s.class_id = p.class_id)
    join parent_students ps on ps.student_id = s.id
    where p.id = ${postId}
      ${onlyAwaiting ? sql`and not exists (select 1 from consent_responses r where r.post_id = p.id and r.student_id = s.id)` : sql``}
    order by s.name`;
  const map = new Map<number, string[]>();
  for (const r of rows) map.set(r.parent_id, [...(map.get(r.parent_id) ?? []), r.name]);
  return map;
}

/**
 * Email and push a newly live post to everyone who can see it, by their notification setting.
 * Posts that ask for permission always reach the parents they ask, whatever their setting.
 * Call only after claiming the post (setting notified_at), so it's sent once.
 */
export async function sendPostEmails(postId: number, baseUrl: string): Promise<void> {
  const [p] = await sql<
    { id: number; type: PostType; title: string | null; body: string; author_id: number; author_name: string;
      class_name: string | null; event_at: Date | null; event_end_at: Date | null; event_location: string | null; respond_by: Date | null;
      time_zone: string | null; needs_consent: boolean; school_id: number; school_name: string; poll_closes_at: Date | null }[]
  >`
    select p.id, p.type, p.title, p.body, p.author_id, u.name as author_name, c.name as class_name,
           p.event_at, p.event_end_at, p.event_location, p.respond_by, p.time_zone, p.needs_consent, p.school_id, s.name as school_name, p.poll_closes_at
    from posts p join users u on u.id = p.author_id join schools s on s.id = p.school_id
    left join classes c on c.id = p.class_id
    where p.id = ${postId}`;
  if (!p) return;

  const info: PostEmailInfo = {
    id: p.id, type: p.type, title: p.title, body: p.body, authorName: p.author_name, className: p.class_name,
    eventAt: p.event_at, eventEndAt: p.event_end_at, eventLocation: p.event_location, respondBy: p.respond_by, needsConsent: p.needs_consent, timeZone: p.time_zone,
    pollClosesAt: p.poll_closes_at,
    pollOptions: p.type === "POLL"
      ? (await sql<{ label: string }[]>`select label from poll_options where post_id = ${p.id} order by position`).map((o) => o.label)
      : undefined,
  };
  const important = p.type !== "UPDATE";
  // Asking for permission names the parent's own children, and reaches them even with notifications off.
  const kids = p.needs_consent ? await slipChildrenByParent(p.id) : new Map<number, string[]>();
  const recipients = (await postAudience(p.id)).filter(
    (u) => u.id !== p.author_id && (kids.has(u.id) || u.notify === "all" || (u.notify === "important" && important)),
  );
  await Promise.all([
    sendEmails(
      recipients.map((u) =>
        postEmail({ to: u.email, post: info, schoolName: p.school_name, schoolId: p.school_id, baseUrl, children: kids.get(u.id) }),
      ),
    ),
    sendPush(recipients.map((u) => ({ userId: u.id, payload: postPush(info, { children: kids.get(u.id) }) }))),
  ]);
}

/**
 * Send the emails for scheduled posts whose time has come. Safe to call often and from
 * several places at once: each post is claimed atomically, so its emails go out once.
 * Returns the ids of posts it published.
 */
export async function publishDuePosts(baseUrl: string): Promise<number[]> {
  const due = await sql<{ id: number }[]>`
    update posts set notified_at = now()
    where notified_at is null and created_at <= now()
    returning id`;
  for (const { id } of due) {
    try {
      await sendPostEmails(id, baseUrl);
    } catch (e) {
      console.error(`Could not send emails for scheduled post ${id}:`, e);
    }
  }
  if (due.length) console.log(`Published ${due.length} scheduled post(s): ${due.map((d) => d.id).join(", ")}`);
  return due.map((d) => d.id);
}
