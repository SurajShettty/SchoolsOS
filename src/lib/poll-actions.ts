"use server";

import { revalidatePath } from "next/cache";
import { requireUser, type CurrentUser } from "./auth";
import { sql } from "./db";
import { canSeePost, pollDetails, pollsFor, type PollDetails, type PollView } from "./queries";
import type { FormState } from "./actions";

type PollRow = { id: number; author_id: number; poll_multi: boolean; poll_closes_at: Date | null };

/** The poll, if this user may see it. */
async function loadPoll(user: CurrentUser, postId: number): Promise<PollRow | null> {
  if (!Number.isInteger(postId) || postId <= 0 || !(await canSeePost(user, postId))) return null;
  const [p] = await sql<PollRow[]>`
    select id, author_id, poll_multi, poll_closes_at from posts where id = ${postId} and type = 'POLL' and created_at <= now()`;
  return p ?? null;
}

async function view(user: CurrentUser, p: PollRow): Promise<PollView> {
  const [fresh] = await sql<PollRow[]>`select id, author_id, poll_multi, poll_closes_at from posts where id = ${p.id}`;
  return (await pollsFor(user, [fresh])).get(p.id)!;
}

/**
 * Vote: `optionIds` replaces the user's current choice (empty takes their vote back).
 * Returns the poll as they now see it, with results.
 */
export async function votePoll(postId: number, optionIds: number[]): Promise<FormState & { poll?: PollView }> {
  const user = await requireUser();
  const p = await loadPoll(user, postId);
  if (!p) return { error: "This poll no longer exists." };
  if (p.author_id === user.id) return { error: "You can't vote in your own poll." };
  if (p.poll_closes_at && p.poll_closes_at.getTime() <= Date.now()) return { error: "This poll has closed." };

  const ids = [...new Set((Array.isArray(optionIds) ? optionIds : []).map(Number))];
  if (!p.poll_multi && ids.length > 1) return { error: "Pick one option." };
  const valid = await sql<{ id: number }[]>`select id from poll_options where post_id = ${postId} and id = any(${ids}::int[])`;
  if (valid.length !== ids.length) return { error: "That option is no longer on the poll." };

  await sql.begin(async (tx) => {
    await tx`delete from poll_votes where post_id = ${postId} and user_id = ${user.id}`;
    if (ids.length) {
      await tx`insert into poll_votes ${tx(ids.map((option_id) => ({ post_id: postId, option_id, user_id: user.id })))}`;
    }
  });
  revalidatePath("/", "layout");
  return { ok: true, at: Date.now(), poll: await view(user, p) };
}

/** Close a poll now, or reopen it (with no closing time). Its author or an admin. */
export async function setPollClosed(postId: number, closed: boolean): Promise<FormState & { poll?: PollView }> {
  const user = await requireUser(["ADMIN", "TEACHER"]);
  const p = await loadPoll(user, postId);
  if (!p || (user.role !== "ADMIN" && p.author_id !== user.id)) return { error: "Only the person who asked, or an admin, can do that." };
  await sql`update posts set poll_closes_at = ${closed ? sql`now()` : null} where id = ${postId}`;
  revalidatePath("/", "layout");
  return { ok: true, at: Date.now(), poll: await view(user, p) };
}

/** Who voted for what, and which parents haven't voted. Its author or an admin. */
export async function getPollDetails(postId: number): Promise<PollDetails | null> {
  const user = await requireUser(["ADMIN", "TEACHER"]);
  const p = await loadPoll(user, postId);
  if (!p || (user.role !== "ADMIN" && p.author_id !== user.id)) return null;
  return pollDetails(postId);
}
