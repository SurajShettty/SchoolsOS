"use server";

import { revalidatePath } from "next/cache";
import { POLL_MAX_OPTIONS, POLL_OPTION_MAX } from "./poll-meta";
import { parseOfficeHours } from "./office-hours";
import { regNoProblem, tidyRegNo } from "./student-meta";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { cookies } from "next/headers";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import { sql, uploadImage, deleteImages } from "./db";
import { createSession, destroySession, getCurrentUser, requireUser, SESSION_COOKIE, type Role } from "./auth";
import { tryPlatformSignIn } from "./platform-auth";
import {
  canSeeConsent, canSeePost, consentDetails, postableClasses, postReceipts, reactionsFor, rsvpDetails, visibleClassIds,
  type Reactor,
  type ConsentAnswer, type ConsentDetails, type PostType, type ReceiptView, type RsvpDetails, type RsvpStatus,
} from "./queries";
import { adminResetEmail, appUrl, postEmail, resetEmail, sendEmails, type PostEmailInfo } from "./email";
import { postPush, sendPush } from "./push";
import { validTimeZone } from "./format";
import { parseLocalDateTime } from "./time";
import { REACTION_KEYS, type Reaction } from "./reactions";
import { publishDuePosts, sendPostEmails, slipChildrenByParent } from "./publish";
import { consumeToken, createPasswordToken } from "./tokens";
import { buildInvites, sendInvites } from "./invites";
import { previewImport, runImport, type ImportKind, type ImportPlan } from "./csv-import";

export type FormState = { error?: string; ok?: boolean; at?: number; invited?: boolean; scheduledFor?: string };

const str = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();

/** A registration number as typed: "" means assign the next one. Returns an error message when it isn't usable. */
function readRegNo(fd: FormData): { value: string } | { error: string } {
  const value = tidyRegNo(str(fd, "registrationNumber"));
  const error = regNoProblem(value);
  return error ? { error } : { value };
}

/** Postgres unique-constraint violation. */
const isUniqueViolation = (e: unknown) => (e as { code?: string })?.code === "23505";

// ---------- Auth ----------

export async function login(_: FormState, fd: FormData): Promise<FormState> {
  const email = str(fd, "email").toLowerCase();
  const password = String(fd.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password." };

  const [user] = await sql<{ id: number; password_hash: string }[]>`
    select id, password_hash from users where lower(email) = ${email}`;
  if (user && (await bcrypt.compare(password, user.password_hash))) {
    await createSession(user.id);
    redirect(safeNext(str(fd, "next")));
  }

  // The team that runs SchoolsOS signs in here too, and goes to the all-schools dashboard.
  const platform = await tryPlatformSignIn(email, password);
  if (platform === "ok") {
    const next = str(fd, "next");
    redirect(next === "/platform" || next.startsWith("/platform/") ? safeNext(next) : "/platform");
  }
  if (platform && typeof platform === "object") {
    return { error: `Too many wrong passwords. Try again in ${platform.lockedMinutes} minute${platform.lockedMinutes === 1 ? "" : "s"}.` };
  }
  return { error: "That email and password don't match an account." };
}

/**
 * School signup: a new school gets its own space, and the person signing up becomes its first admin.
 * Everything else (classes, teachers, parents) is added from inside the app.
 */
export async function signUpSchool(_: FormState, fd: FormData): Promise<FormState> {
  // Bots fill in every field; people never see this one.
  if (str(fd, "website")) return { error: "Something went wrong. Please try again." };
  const schoolName = str(fd, "schoolName");
  const name = str(fd, "name");
  const title = str(fd, "title");
  const email = str(fd, "email").toLowerCase();
  if (schoolName.length < 3) return { error: "Enter your school's full name." };
  if (schoolName.length > 120) return { error: "Keep the school name under 120 characters." };
  if (!name) return { error: "Enter your name." };
  if (name.length > 100) return { error: "Keep your name under 100 characters." };
  if (title.length > 60) return { error: "Keep your role under 60 characters." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) return { error: "Enter a valid email address." };
  const problem = checkNewPassword(fd);
  if (problem) return { error: problem };

  const hash = await bcrypt.hash(String(fd.get("password")), 10);
  let userId: number;
  try {
    userId = await sql.begin(async (tx) => {
      const [school] = await tx<{ id: number }[]>`insert into schools (name, time_zone) values (${schoolName}, ${validTimeZone(str(fd, "tz")) ?? null}) returning id`;
      const [user] = await tx<{ id: number }[]>`
        insert into users (school_id, name, email, password_hash, role, title, must_change_password)
        values (${school.id}, ${name}, ${email}, ${hash}, 'ADMIN', ${title || null}, false)
        returning id`;
      return user.id;
    });
  } catch (e) {
    if (isUniqueViolation(e)) return { error: "That email already has a SchoolsOS account. Sign in instead, or use a different email." };
    throw e;
  }
  await createSession(userId);
  redirect("/?welcome=1");
}

/** Admins: the school's name and the short line shown under it. */
export async function updateSchool(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireUser(["ADMIN"]);
  const name = str(fd, "schoolName");
  const tagline = str(fd, "tagline");
  if (name.length < 3) return { error: "Enter the school's full name." };
  if (name.length > 120) return { error: "Keep the school name under 120 characters." };
  if (tagline.length > 140) return { error: "Keep the tagline under 140 characters." };
  const timeZone = validTimeZone(str(fd, "timeZone"));
  if (!timeZone) return { error: "Choose the school's time zone." };
  await sql`update schools set name = ${name}, tagline = ${tagline || null}, time_zone = ${timeZone} where id = ${admin.schoolId}`;
  revalidatePath("/", "layout");
  return { ok: true, at: Date.now() };
}

/** Only allow redirects to paths on this site. */
function safeNext(next: string) {
  return next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/";
}

const MIN_PASSWORD = 8;

function checkNewPassword(fd: FormData): string | null {
  const password = String(fd.get("password") ?? "");
  const confirm = String(fd.get("confirm") ?? "");
  if (password.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
  if (password.length > 200) return "That password is too long.";
  if (password !== confirm) return "The two passwords don't match.";
  return null;
}

// ---------- Passwords ----------

/** "Forgot password": always answers the same way, so it can't be used to find out who has an account. */
export async function requestPasswordReset(_: FormState, fd: FormData): Promise<FormState> {
  const email = str(fd, "email").toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter the email you sign in with." };
  const baseUrl = await appUrl();
  after(async () => {
    const [user] = await sql<{ id: number; name: string; email: string; school_id: number; school_name: string }[]>`
      select u.id, u.name, u.email, u.school_id, s.name as school_name
      from users u join schools s on s.id = u.school_id where lower(u.email) = ${email}`;
    if (!user) return;
    const token = await createPasswordToken(user.id, "reset");
    await sendEmails([
      resetEmail({
        to: user.email,
        name: user.name,
        schoolName: user.school_name,
        schoolId: user.school_id,
        link: `${baseUrl}/reset-password?token=${token}`,
      }),
    ]);
  });
  return { ok: true, at: Date.now() };
}

/** Set a password from an invite or reset link, then sign in. */
export async function resetPassword(_: FormState, fd: FormData): Promise<FormState> {
  const problem = checkNewPassword(fd);
  if (problem) return { error: problem };
  const userId = await consumeToken(str(fd, "token"));
  if (!userId) return { error: "This link has expired or was already used. Ask for a new one." };
  const hash = await bcrypt.hash(String(fd.get("password")), 10);
  await sql.begin(async (tx) => {
    await tx`update users set password_hash = ${hash}, must_change_password = false where id = ${userId}`;
    await tx`delete from sessions where user_id = ${userId}`; // sign out everywhere else
  });
  await createSession(userId);
  redirect("/");
}

/** First sign-in with a temporary password: choose your own. */
export async function setInitialPassword(_: FormState, fd: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const problem = checkNewPassword(fd);
  if (problem) return { error: problem };
  const hash = await bcrypt.hash(String(fd.get("password")), 10);
  await sql`update users set password_hash = ${hash}, must_change_password = false where id = ${user.id}`;
  redirect("/");
}

export async function changePassword(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const [row] = await sql<{ password_hash: string }[]>`select password_hash from users where id = ${user.id}`;
  if (!row || !(await bcrypt.compare(String(fd.get("current") ?? ""), row.password_hash))) {
    return { error: "Your current password isn't right." };
  }
  const problem = checkNewPassword(fd);
  if (problem) return { error: problem };
  const hash = await bcrypt.hash(String(fd.get("password")), 10);
  const current = (await cookies()).get(SESSION_COOKIE)?.value ?? "";
  await sql.begin(async (tx) => {
    await tx`update users set password_hash = ${hash}, must_change_password = false where id = ${user.id}`;
    await tx`delete from sessions where user_id = ${user.id} and token <> ${current}`; // sign out other devices
  });
  return { ok: true, at: Date.now() };
}

export async function updateNotifications(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const notify = str(fd, "notify");
  if (!["all", "important", "none"].includes(notify)) return { error: "Pick one of the options." };
  await sql`update users set notify = ${notify} where id = ${user.id}`;
  revalidatePath("/settings");
  return { ok: true, at: Date.now() };
}

/** Teachers: set office hours for messages, or turn them off. */
export async function updateOfficeHours(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser(["TEACHER"]);
  if (fd.get("enabled") !== "on") {
    await sql`update users set office_hours = null where id = ${user.id}`;
  } else {
    const start = str(fd, "start");
    const end = str(fd, "end");
    const hours = parseOfficeHours({ days: fd.getAll("day").map(Number), start, end });
    if (!fd.getAll("day").length) return { error: "Pick at least one day." };
    if (!hours) return { error: "The end time has to be after the start time." };
    await sql`update users set office_hours = ${sql.json(hours)} where id = ${user.id}`;
  }
  revalidatePath("/settings");
  revalidatePath("/messages", "layout");
  return { ok: true, at: Date.now() };
}

export async function logout() {
  await destroySession();
  redirect("/login");
}

// ---------- Posts ----------

const IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
};
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** Stored image paths look like "/uploads/<name>"; the file in the bucket is <name>. */
const imageName = (image: string) => image.split("/").pop()!;

type PostContent = {
  title: string | null;
  body: string;
  eventAt: Date | null;
  /** Optional; null means calendars show DEFAULT_EVENT_MINUTES. */
  eventEndAt: Date | null;
  eventLocation: string | null;
  respondBy: Date | null;
  /** Asks each child's parents for a yes or no: permission slips always, events when the poster chose to. */
  needsConsent: boolean;
  timeZone: string | null;
};

const MAX_EVENT_DAYS = 14;

// PERMISSION is no longer offered: announcements and events can ask for permission instead.
const POST_TYPES: PostType[] = ["UPDATE", "ANNOUNCEMENT", "EVENT", "POLL"];

/**
 * Validate the text, event and permission fields shared by new and edited posts.
 * `needsConsent` comes from the form for new posts and from the post itself when editing.
 */
function readPostContent(fd: FormData, type: PostType, isNew: boolean, needsConsent: boolean): PostContent | { error: string } {
  const title = str(fd, "title") || null;
  const body = str(fd, "body");
  // A poll's question is its title; the details are optional.
  if (type === "POLL" && !title) return { error: "Ask your question in the title." };
  if (!body && type !== "POLL") return { error: "Write something before posting." };
  if (body.length > 5000) return { error: "Posts can be up to 5,000 characters." };
  if (title && title.length > 120) return { error: "Titles can be up to 120 characters." };

  let eventAt: Date | null = null;
  let eventEndAt: Date | null = null;
  let eventLocation: string | null = null;
  if (type === "EVENT") {
    if (!title) return { error: "Events need a title." };
    eventAt = parseLocalDateTime(str(fd, "eventAt"), str(fd, "tz"));
    if (!eventAt) return { error: "Choose a date and time for the event." };
    const end = str(fd, "eventEndAt");
    if (end) {
      eventEndAt = parseLocalDateTime(end, str(fd, "tz"));
      if (!eventEndAt) return { error: "Choose a valid end time, or leave it empty." };
      if (eventEndAt <= eventAt) return { error: "The event has to end after it starts." };
      if (eventEndAt.getTime() - eventAt.getTime() > MAX_EVENT_DAYS * 864e5) return { error: `Events can last up to ${MAX_EVENT_DAYS} days.` };
    }
    eventLocation = str(fd, "eventLocation") || null;
  }

  let respondBy: Date | null = null;
  if (needsConsent) {
    if (type !== "EVENT" && !title) return { error: "Say what you're asking permission for in the title." };
    const day = str(fd, "respondBy");
    if (day) {
      // A reply-by date means the end of that day where the teacher is.
      respondBy = /^\d{4}-\d{2}-\d{2}$/.test(day) ? parseLocalDateTime(`${day}T23:59`, str(fd, "tz")) : null;
      if (!respondBy) return { error: "Choose a valid reply-by date." };
      if (eventAt && respondBy > eventAt) {
        // Replying "by the day of the event" means until it starts.
        if (respondBy.getTime() - eventAt.getTime() >= 864e5) return { error: "The reply-by date can't be after the event." };
        respondBy = eventAt;
      }
      if (isNew && respondBy.getTime() < Date.now()) return { error: "The reply-by date has already passed." };
    } else if (eventAt) {
      // Without a date, parents can answer until the event starts.
      respondBy = eventAt;
    }
  }
  return { title, body, eventAt, eventEndAt, eventLocation, respondBy, needsConsent, timeZone: validTimeZone(str(fd, "tz")) ?? null };
}

const MAX_SCHEDULE_DAYS = 90;

/**
 * Read the optional "publishAt" field (datetime-local, in the poster's zone).
 * Returns null to publish now, a future Date to schedule, or an error.
 */
function readPublishAt(fd: FormData, content: PostContent): Date | null | { error: string } {
  const value = str(fd, "publishAt");
  if (!value) return null;
  const at = parseLocalDateTime(value, str(fd, "tz"));
  if (!at) return { error: "Choose a valid date and time to publish." };
  if (at.getTime() < Date.now() + 60_000) return { error: "Pick a publish time in the future, or post it now." };
  if (at.getTime() > Date.now() + MAX_SCHEDULE_DAYS * 864e5) return { error: `Posts can be scheduled up to ${MAX_SCHEDULE_DAYS} days ahead.` };
  if (content.eventAt && at >= content.eventAt) return { error: "Publish the post before the event starts." };
  if (content.respondBy && at >= content.respondBy) return { error: "Publish the post before its reply-by date." };
  return at;
}

/** A new poll's options (2 to 6, no repeats), whether several can be picked, and when it closes. */
function readPoll(fd: FormData, publishAt: Date | null): { options: string[]; multi: boolean; closesAt: Date | null } | { error: string } {
  const options = fd.getAll("option").map((o) => String(o).trim()).filter(Boolean);
  if (options.length < 2) return { error: "Give at least two options to choose from." };
  if (options.length > POLL_MAX_OPTIONS) return { error: `Polls can have up to ${POLL_MAX_OPTIONS} options.` };
  if (options.some((o) => o.length > POLL_OPTION_MAX)) return { error: `Keep each option under ${POLL_OPTION_MAX} characters.` };
  if (new Set(options.map((o) => o.toLowerCase())).size !== options.length) return { error: "Two of the options are the same." };
  let closesAt: Date | null = null;
  const value = str(fd, "pollClosesAt");
  if (value) {
    closesAt = parseLocalDateTime(value, str(fd, "tz"));
    if (!closesAt) return { error: "Choose a valid closing time." };
    if (closesAt.getTime() < (publishAt?.getTime() ?? Date.now()) + 5 * 60_000) {
      return { error: publishAt ? "Close the poll after it's published." : "Pick a closing time in the future." };
    }
    if (closesAt.getTime() > Date.now() + 180 * 864e5) return { error: "Polls can stay open for up to 6 months." };
  }
  return { options, multi: fd.get("pollMulti") === "on", closesAt };
}

/** Upload the form's "image" file, if any. Returns its stored path, null for no file, or an error. */
async function storeImage(fd: FormData): Promise<string | null | { error: string }> {
  const file = fd.get("image");
  if (!(file instanceof File) || file.size === 0) return null;
  const ext = IMAGE_TYPES[file.type];
  if (!ext) return { error: "Images must be JPG, PNG, WebP or GIF." };
  if (file.size > MAX_IMAGE_BYTES) return { error: "Images can be up to 5 MB." };
  const name = crypto.randomBytes(12).toString("hex") + ext;
  try {
    await uploadImage(name, await file.arrayBuffer(), file.type);
  } catch (e) {
    console.error(e);
    return { error: "The photo couldn't be uploaded. Please try again." };
  }
  return `/uploads/${name}`;
}

export async function createPost(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser(["ADMIN", "TEACHER"]);

  const type = str(fd, "type") as PostType;
  if (!POST_TYPES.includes(type)) return { error: "Pick a post type." };

  const needsConsent = (type === "EVENT" || type === "ANNOUNCEMENT") && fd.get("askConsent") === "on";
  const content = readPostContent(fd, type, true, needsConsent);
  if ("error" in content) return content;
  const { title, body, eventAt, eventEndAt, eventLocation, respondBy, timeZone } = content;

  const audience = str(fd, "audience");
  let classId: number | null = null;
  if (audience && audience !== "school") {
    classId = Number(audience);
    if (!(await postableClasses(user)).some((c) => c.id === classId)) {
      return { error: "You can't post to that class." };
    }
  }

  const publishAt = readPublishAt(fd, content);
  if (publishAt && "error" in publishAt) return publishAt;

  const poll = type === "POLL" ? readPoll(fd, publishAt) : null;
  if (poll && "error" in poll) return poll;

  const image = await storeImage(fd);
  if (image && typeof image === "object") return image;

  const pinned = user.role === "ADMIN" && fd.get("pinned") === "on";

  // created_at is when the post goes live; a scheduled post's emails wait for publishDuePosts.
  const created = await sql.begin(async (tx) => {
    const [row] = await tx<{ id: number }[]>`
      insert into posts (school_id, author_id, class_id, type, title, body, image, event_at, event_end_at, event_location, pinned, respond_by,
                         needs_consent, time_zone, poll_multi, poll_closes_at, created_at, notified_at)
      values (${user.schoolId}, ${user.id}, ${classId}, ${type}, ${title}, ${body}, ${image}, ${eventAt}, ${eventEndAt}, ${eventLocation}, ${pinned},
              ${respondBy}, ${needsConsent}, ${timeZone}, ${poll?.multi ?? false}, ${poll?.closesAt ?? null},
              coalesce(${publishAt}, now()), ${publishAt ? null : tx`now()`})
      returning id`;
    if (poll) {
      await tx`insert into poll_options ${tx(poll.options.map((label, position) => ({ post_id: row.id, position, label })))}`;
    }
    return row;
  });

  if (!publishAt) {
    const baseUrl = await appUrl();
    // Email the audience after responding, so posting stays fast.
    after(() => sendPostEmails(created!.id, baseUrl));
  }

  revalidatePath("/", "layout");
  return { ok: true, at: Date.now(), scheduledFor: publishAt?.toISOString() };
}

/** Whether the signed-in user may manage this scheduled post (its author or an admin). */
async function canManageScheduled(postId: number): Promise<boolean> {
  const user = await requireUser(["ADMIN", "TEACHER"]);
  const [post] = await sql<{ author_id: number }[]>`
    select author_id from posts where id = ${postId} and school_id = ${user.schoolId} and created_at > now()`;
  return !!post && (user.role === "ADMIN" || post.author_id === user.id);
}

/** Publish a scheduled post right away. */
export async function publishNow(postId: number): Promise<FormState> {
  if (!(await canManageScheduled(postId))) return { error: "This post isn't scheduled any more." };
  await sql`update posts set created_at = now() where id = ${postId} and created_at > now()`;
  const baseUrl = await appUrl();
  after(() => publishDuePosts(baseUrl));
  revalidatePath("/", "layout");
  return { ok: true, at: Date.now() };
}

/**
 * Edit a post's text, event details and photo. Author or admin only.
 * Type and audience can't change: the post has already been emailed to, and counted for, that audience.
 * Edits don't send new emails.
 */
export async function updatePost(postId: number, _: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser(["ADMIN", "TEACHER"]);
  const [post] = await sql<{ author_id: number; type: PostType; image: string | null; scheduled: boolean; needs_consent: boolean }[]>`
    select author_id, type, image, needs_consent, created_at > now() as scheduled from posts where id = ${postId} and school_id = ${user.schoolId}`;
  if (!post) return { error: "This post no longer exists." };
  if (user.role !== "ADMIN" && post.author_id !== user.id) return { error: "Only the author or an admin can edit this post." };

  const content = readPostContent(fd, post.type, false, post.needs_consent);
  if ("error" in content) return content;

  // Still scheduled: the publish time can move too (it's required in the form).
  let publishAt: Date | null = null;
  if (post.scheduled) {
    const at = readPublishAt(fd, content);
    if (at && "error" in at) return at;
    if (!at) return { error: "Choose when to publish, or use Publish now." };
    publishAt = at;
  }

  // Photo: keep it, remove it, or replace it with a new upload.
  const uploaded = await storeImage(fd);
  if (uploaded && typeof uploaded === "object") return uploaded;
  const removeImage = fd.get("removeImage") === "on";
  const image = uploaded ?? (removeImage ? null : post.image);

  const { title, body, eventAt, eventEndAt, eventLocation, respondBy, timeZone } = content;
  await sql`
    update posts set title = ${title}, body = ${body}, event_at = ${eventAt}, event_end_at = ${eventEndAt}, event_location = ${eventLocation},
                     respond_by = ${respondBy}, time_zone = coalesce(${timeZone}, time_zone),
                     image = ${image},
                     ${publishAt ? sql`created_at = ${publishAt}` : sql`edited_at = now()`}
    where id = ${postId}`;
  if (post.image && post.image !== image) await deleteImages([imageName(post.image)]);

  revalidatePath("/", "layout");
  return { ok: true, at: Date.now() };
}

export async function deletePost(postId: number) {
  const user = await requireUser();
  const [post] = await sql<{ author_id: number; image: string | null }[]>`
    select author_id, image from posts where id = ${postId} and school_id = ${user.schoolId}`;
  if (!post) return;
  if (user.role !== "ADMIN" && post.author_id !== user.id) throw new Error("Not allowed");
  await sql`delete from posts where id = ${postId}`;
  if (post.image) await deleteImages([imageName(post.image)]);
  revalidatePath("/", "layout");
}

export async function togglePin(postId: number) {
  const user = await requireUser(["ADMIN"]);
  await sql`update posts set pinned = not pinned where id = ${postId} and school_id = ${user.schoolId}`;
  revalidatePath("/", "layout");
}

/** React to a post (replacing any earlier reaction), or remove your reaction with null. */
export async function setReaction(postId: number, reaction: Reaction | null): Promise<FormState> {
  const user = await requireUser();
  if (reaction !== null && !REACTION_KEYS.includes(reaction)) return { error: "Unknown reaction." };
  if (!(await canSeePost(user, postId))) return { error: "Post not found." };
  if (reaction === null) {
    await sql`delete from post_reactions where post_id = ${postId} and user_id = ${user.id}`;
  } else {
    await sql`
      insert into post_reactions (post_id, user_id, reaction) values (${postId}, ${user.id}, ${reaction})
      on conflict (post_id, user_id) do update set reaction = excluded.reaction, created_at = now()`;
  }
  revalidatePath("/", "layout");
  return { ok: true, at: Date.now() };
}

/** Who reacted to a post. Anyone who can see the post. */
export async function getReactions(postId: number): Promise<Reactor[] | null> {
  const user = await requireUser();
  if (!(await canSeePost(user, postId))) return null;
  return reactionsFor(postId);
}

export async function addComment(postId: number, _: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!(await canSeePost(user, postId))) return { error: "Post not found." };
  const body = str(fd, "body");
  if (!body) return { error: "Write a comment first." };
  if (body.length > 1000) return { error: "Comments can be up to 1,000 characters." };
  await sql`insert into comments (post_id, user_id, body) values (${postId}, ${user.id}, ${body})`;
  revalidatePath("/", "layout");
  return { ok: true, at: Date.now() };
}

export async function deleteComment(commentId: number) {
  const user = await requireUser();
  const [row] = await sql<{ user_id: number }[]>`
    select c.user_id from comments c join posts p on p.id = c.post_id
    where c.id = ${commentId} and p.school_id = ${user.schoolId}`;
  if (!row) return;
  if (user.role !== "ADMIN" && row.user_id !== user.id) throw new Error("Not allowed");
  await sql`delete from comments where id = ${commentId}`;
  revalidatePath("/", "layout");
}

// ---------- Event RSVPs ----------

/** Answer "going" / "not going" for an event, or clear the answer with null. */
export async function setRsvp(postId: number, status: RsvpStatus | null): Promise<FormState> {
  const user = await requireUser();
  if (status !== null && status !== "going" && status !== "not_going") return { error: "Choose going or not going." };
  if (!(await canSeePost(user, postId))) return { error: "Event not found." };
  const [post] = await sql<{ type: PostType; author_id: number; event_at: Date | null }[]>`
    select type, author_id, event_at from posts where id = ${postId}`;
  if (!post || post.type !== "EVENT") return { error: "Only events take RSVPs." };
  if (post.author_id === user.id) return { error: "You're organising this event." };
  if (post.event_at && post.event_at.getTime() < Date.now()) return { error: "This event has already started." };

  if (status === null) {
    await sql`delete from event_rsvps where post_id = ${postId} and user_id = ${user.id}`;
  } else {
    await sql`
      insert into event_rsvps (post_id, user_id, status) values (${postId}, ${user.id}, ${status})
      on conflict (post_id, user_id) do update set status = excluded.status, updated_at = now()`;
  }
  revalidatePath("/", "layout");
  return { ok: true, at: Date.now() };
}

/** Who's going, not going, and which parents haven't replied. Author or admin only. */
export async function getRsvpDetails(postId: number): Promise<RsvpDetails | null> {
  const user = await requireUser(["ADMIN", "TEACHER"]);
  const [post] = await sql<{ author_id: number; type: PostType }[]>`
    select author_id, type from posts where id = ${postId} and school_id = ${user.schoolId}`;
  if (!post || post.type !== "EVENT" || (user.role !== "ADMIN" && post.author_id !== user.id)) return null;
  return rsvpDetails(postId);
}

// ---------- Permission slips ----------

/** A parent answers yes or no for one of their children. Answers can change until the reply-by date. */
export async function setConsent(postId: number, studentId: number, answer: ConsentAnswer): Promise<FormState> {
  const user = await requireUser(["PARENT"]);
  if (answer !== "yes" && answer !== "no") return { error: "Choose yes or no." };
  const [row] = await sql<{ respond_by: Date | null }[]>`
    select p.respond_by
    from posts p
    join students s on s.id = ${studentId} and s.school_id = p.school_id and (p.class_id is null or s.class_id = p.class_id)
    join parent_students ps on ps.student_id = s.id and ps.parent_id = ${user.id}
    where p.id = ${postId} and p.needs_consent and p.school_id = ${user.schoolId} and p.created_at <= now()`;
  if (!row) return { error: "This form isn't for your child." };
  if (row.respond_by && row.respond_by.getTime() < Date.now()) return { error: "Replies for this form have closed." };

  await sql`
    insert into consent_responses (post_id, student_id, answer, parent_id)
    values (${postId}, ${studentId}, ${answer}, ${user.id})
    on conflict (post_id, student_id) do update
      set answer = excluded.answer, parent_id = excluded.parent_id, answered_at = now()`;
  revalidatePath("/", "layout");
  return { ok: true, at: Date.now() };
}

/** Load a slip and check the signed-in staff member may see its responses. */
async function staffSlip(postId: number) {
  const user = await requireUser(["ADMIN", "TEACHER"]);
  const [post] = await sql<
    { author_id: number; author_name: string; class_id: number | null; class_name: string | null; type: PostType;
      title: string | null; body: string; respond_by: Date | null; time_zone: string | null; consent_reminder_at: Date | null;
      needs_consent: boolean; event_at: Date | null; event_end_at: Date | null; event_location: string | null }[]
  >`
    select p.author_id, u.name as author_name, p.class_id, c.name as class_name, p.type, p.title, p.body,
           p.respond_by, p.time_zone, p.consent_reminder_at, p.needs_consent, p.event_at, p.event_end_at, p.event_location
    from posts p join users u on u.id = p.author_id left join classes c on c.id = p.class_id
    where p.id = ${postId} and p.school_id = ${user.schoolId} and p.created_at <= now()`;
  if (!post || !post.needs_consent || !canSeeConsent(user, post, await visibleClassIds(user))) return null;
  return { user, post };
}

/** Every child the slip covers with their answer. Admins, the author and the class's teachers. */
export async function getConsentDetails(postId: number): Promise<ConsentDetails | null> {
  const slip = await staffSlip(postId);
  if (!slip) return null;
  const details = await consentDetails(postId);
  // Parents' email addresses stay on the server.
  return details && {
    ...details,
    students: details.students.map((s) => ({ ...s, parents: s.parents.map((p) => ({ ...p, email: "" })) })),
  };
}

/** Email and notify the parents of children with no answer yet. At most every 12 hours. */
export async function remindConsent(postId: number): Promise<FormState & { sent?: number }> {
  const slip = await staffSlip(postId);
  if (!slip) return { error: "You can't send reminders for this form." };
  const { user, post } = slip;
  if (post.respond_by && post.respond_by.getTime() < Date.now()) return { error: "Replies for this form have closed." };
  if (post.consent_reminder_at && Date.now() - post.consent_reminder_at.getTime() < REMINDER_GAP_HOURS * 3600_000) {
    return { error: `A reminder already went out in the last ${REMINDER_GAP_HOURS} hours.` };
  }
  const kids = await slipChildrenByParent(postId, true);
  if (!kids.size) return { error: "No one left to remind: every child with a parent account has an answer." };
  const parents = await sql<{ id: number; email: string }[]>`select id, email from users where id = any(${[...kids.keys()]}::int[])`;

  await sql`update posts set consent_reminder_at = now() where id = ${postId}`;
  const baseUrl = await appUrl();
  const info: PostEmailInfo = {
    id: postId, type: post.type, title: post.title, body: post.body, authorName: post.author_name, className: post.class_name,
    eventAt: post.event_at, eventEndAt: post.event_end_at, eventLocation: post.event_location, respondBy: post.respond_by, needsConsent: true, timeZone: post.time_zone,
  };
  after(() =>
    Promise.all([
      sendEmails(
        parents.map((p) =>
          postEmail({
            to: p.email, post: info, schoolName: user.schoolName, schoolId: user.schoolId, baseUrl,
            reminder: true, children: kids.get(p.id),
          }),
        ),
      ),
      sendPush(parents.map((p) => ({ userId: p.id, payload: postPush(info, { reminder: true, children: kids.get(p.id) }) }))),
    ]),
  );
  revalidatePath("/", "layout");
  return { ok: true, at: Date.now(), sent: parents.length };
}

// ---------- Read receipts ----------

/** Record that the signed-in user has seen these posts (called as cards scroll into view). */
export async function markRead(postIds: number[]) {
  const user = await getCurrentUser();
  if (!user || !Array.isArray(postIds)) return;
  const ids = postIds.filter((n) => Number.isInteger(n) && n > 0).slice(0, 100);
  if (!ids.length) return;
  // Only posts this user is allowed to see.
  const visible = await Promise.all(ids.map((id) => canSeePost(user, id)));
  const allowed = ids.filter((_, i) => visible[i]);
  if (!allowed.length) return;
  await sql`
    insert into post_reads (post_id, user_id)
    select unnest(${allowed}::int[]), ${user.id}
    on conflict do nothing`;
}

/** Who has and hasn't seen a post. Author or admin only. */
export async function getReceipts(postId: number): Promise<ReceiptView | null> {
  const user = await requireUser(["ADMIN", "TEACHER"]);
  const [post] = await sql<{ author_id: number }[]>`
    select author_id from posts where id = ${postId} and school_id = ${user.schoolId}`;
  if (!post || (user.role !== "ADMIN" && post.author_id !== user.id)) return null;
  return postReceipts(postId);
}

const REMINDER_GAP_HOURS = 12;

/** Email and notify the parents who haven't seen a post yet. Author or admin only; at most every 12 hours. */
export async function remindUnread(postId: number): Promise<FormState> {
  const user = await requireUser(["ADMIN", "TEACHER"]);
  const [post] = await sql<
    { author_id: number; author_name: string; type: PostType; title: string | null; body: string; class_name: string | null;
      event_at: Date | null; event_end_at: Date | null; event_location: string | null; last_reminder_at: Date | null; respond_by: Date | null; time_zone: string | null;
      needs_consent: boolean }[]
  >`
    select p.author_id, u.name as author_name, p.type, p.title, p.body, c.name as class_name, p.event_at, p.event_end_at, p.event_location, p.last_reminder_at,
           p.respond_by, p.time_zone, p.needs_consent
    from posts p join users u on u.id = p.author_id left join classes c on c.id = p.class_id
    where p.id = ${postId} and p.school_id = ${user.schoolId} and p.created_at <= now()`;
  if (!post) return { error: "Post not found." };
  if (user.role !== "ADMIN" && post.author_id !== user.id) return { error: "Only the author or an admin can send reminders." };
  if (post.last_reminder_at && Date.now() - post.last_reminder_at.getTime() < REMINDER_GAP_HOURS * 3600_000) {
    return { error: `A reminder already went out in the last ${REMINDER_GAP_HOURS} hours.` };
  }

  const { notSeen } = await postReceipts(postId);
  if (!notSeen.length) return { error: "Every parent has already seen this." };
  const ids = notSeen.map((p) => p.id);
  const people = await sql<{ id: number; email: string }[]>`select id, email from users where id = any(${ids}::int[])`;

  await sql`update posts set last_reminder_at = now() where id = ${postId}`;
  const baseUrl = await appUrl();
  const info: PostEmailInfo = {
    id: postId, type: post.type, title: post.title, body: post.body, authorName: post.author_name,
    className: post.class_name, eventAt: post.event_at, eventEndAt: post.event_end_at, eventLocation: post.event_location,
    respondBy: post.respond_by, needsConsent: post.needs_consent, timeZone: post.time_zone,
  };
  after(() =>
    Promise.all([
      sendEmails(
        people.map((p) =>
          postEmail({ to: p.email, post: info, schoolName: user.schoolName, schoolId: user.schoolId, baseUrl, reminder: true }),
        ),
      ),
      sendPush(people.map((p) => ({ userId: p.id, payload: postPush(info, { reminder: true }) }))),
    ]),
  );
  revalidatePath("/", "layout");
  return { ok: true, at: Date.now() };
}

// ---------- Admin: people ----------

const ADMIN_RESET_HOURS = 24;

/**
 * Admin: email someone a link to set their password. People who have never signed in get their
 * invite again; everyone else gets a reset link (24 hours). Their current password keeps working
 * until they use it.
 */
export async function sendPasswordLink(userId: number): Promise<FormState> {
  const admin = await requireUser(["ADMIN"]);
  const [u] = await sql<{ id: number; name: string; email: string; last_seen_at: Date | null }[]>`
    select id, name, email, last_seen_at from users where id = ${userId} and school_id = ${admin.schoolId}`;
  if (!u) return { error: "Person not found." };
  const base = await appUrl();
  const messages = u.last_seen_at
    ? [
        adminResetEmail({
          to: u.email, name: u.name, schoolName: admin.schoolName, schoolId: admin.schoolId, sentBy: admin.name, hours: ADMIN_RESET_HOURS,
          link: `${base}/reset-password?token=${await createPasswordToken(u.id, "reset", ADMIN_RESET_HOURS)}`,
        }),
      ]
    : await buildInvites([userId], admin.name, base);
  after(() => sendEmails(messages));
  revalidatePath("/admin/people");
  revalidatePath("/admin/engagement");
  return { ok: true, at: Date.now() };
}

/**
 * Admin: give someone a temporary password (for a parent who can't get at their email).
 * They must choose their own the next time they sign in, and are signed out everywhere now.
 * Not for yourself: change your own password in Settings.
 */
export async function setTemporaryPassword(userId: number, _: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireUser(["ADMIN"]);
  if (userId === admin.id) return { error: "Change your own password under Settings." };
  const password = String(fd.get("password") ?? "");
  if (password.length < MIN_PASSWORD) return { error: `Use at least ${MIN_PASSWORD} characters.` };
  if (password.length > 200) return { error: "Keep it under 200 characters." };
  if (password.trim() !== password) return { error: "Remove the spaces at the start or end." };
  const hash = await bcrypt.hash(password, 10);
  const done = await sql.begin(async (tx) => {
    const rows = await tx`
      update users set password_hash = ${hash}, must_change_password = true
      where id = ${userId} and school_id = ${admin.schoolId} returning id`;
    if (!rows.length) return false;
    await tx`delete from sessions where user_id = ${userId}`;
    // Links emailed earlier would let someone skip choosing a new password; stop them working.
    await tx`delete from password_tokens where user_id = ${userId} and used_at is null`;
    return true;
  });
  if (!done) return { error: "Person not found." };
  revalidatePath("/admin/people");
  return { ok: true, at: Date.now() };
}

/**
 * Admin: email a fresh set-your-password link to every parent who has never signed in,
 * skipping anyone invited in the last 24 hours. Returns how many were sent.
 */
export async function resendParentInvites(): Promise<FormState & { sent?: number }> {
  const admin = await requireUser(["ADMIN"]);
  const rows = await sql<{ id: number }[]>`
    select u.id from users u
    where u.school_id = ${admin.schoolId} and u.role = 'PARENT' and u.last_seen_at is null
      and not exists (select 1 from password_tokens t where t.user_id = u.id and t.purpose = 'invite'
                      and t.created_at > now() - interval '24 hours')`;
  if (!rows.length) return { error: "Everyone who hasn't signed in was invited in the last 24 hours." };
  const messages = await buildInvites(rows.map((r) => r.id), admin.name, await appUrl());
  after(() => sendEmails(messages));
  revalidatePath("/admin/engagement");
  return { ok: true, at: Date.now(), sent: rows.length };
}

const ids = (fd: FormData, key: string) =>
  fd
    .getAll(key)
    .map((v) => Number(v))
    .filter((n) => Number.isInteger(n) && n > 0);

export async function createPerson(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireUser(["ADMIN"]);
  const name = str(fd, "name");
  const email = str(fd, "email").toLowerCase();
  const role = str(fd, "role") as Role;
  const title = str(fd, "title") || null;
  const password = String(fd.get("password") ?? "");

  if (!name) return { error: "Enter a name." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter a valid email address." };
  if (!["ADMIN", "TEACHER", "PARENT"].includes(role)) return { error: "Choose a role." };
  // No password: email them an invite to set their own. With one: they must change it on first sign-in.
  const invite = password === "";
  if (!invite && password.length < MIN_PASSWORD) return { error: `Passwords need at least ${MIN_PASSWORD} characters.` };

  const hash = await bcrypt.hash(invite ? crypto.randomBytes(32).toString("hex") : password, 10);
  let newId = 0;
  const classIds = ids(fd, "classIds");
  const studentIds = ids(fd, "studentIds");

  try {
    await sql.begin(async (tx) => {
      const [u] = await tx<{ id: number }[]>`
        insert into users (school_id, name, email, password_hash, role, title, must_change_password)
        values (${admin.schoolId}, ${name}, ${email}, ${hash}, ${role}, ${title}, ${!invite}) returning id`;
      newId = u!.id;
      if (role === "TEACHER" && classIds.length) {
        await tx`
          insert into teacher_classes (teacher_id, class_id)
          select ${u!.id}, id from classes where id = any(${classIds}::int[]) and school_id = ${admin.schoolId}`;
      }
      if (role === "PARENT" && studentIds.length) {
        await tx`
          insert into parent_students (parent_id, student_id)
          select ${u!.id}, id from students where id = any(${studentIds}::int[]) and school_id = ${admin.schoolId}`;
      }
    });
  } catch (e) {
    if (isUniqueViolation(e)) return { error: "Someone already uses that email." };
    throw e;
  }

  if (invite) {
    const messages = await buildInvites([newId], admin.name, await appUrl());
    after(() => sendEmails(messages));
  }
  revalidatePath("/admin", "layout");
  return { ok: true, at: Date.now(), invited: invite };
}

/**
 * Admin: change someone's name, email and title, and what they're linked to:
 * the classes a teacher teaches, or a parent's children. Their role stays the same.
 */
export async function updatePerson(userId: number, _: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireUser(["ADMIN"]);
  const [person] = await sql<{ id: number; role: Role }[]>`select id, role from users where id = ${userId} and school_id = ${admin.schoolId}`;
  if (!person) return { error: "This person is no longer in the school." };
  const name = str(fd, "name");
  const email = str(fd, "email").toLowerCase();
  const title = person.role === "PARENT" ? null : str(fd, "title") || null;
  if (!name) return { error: "Enter a name." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter a valid email address." };
  if (title && title.length > 80) return { error: "Keep the title under 80 characters." };

  try {
    await sql.begin(async (tx) => {
      await tx`update users set name = ${name}, email = ${email}, title = ${title} where id = ${userId}`;
      if (person.role === "TEACHER") {
        const classIds = ids(fd, "classIds");
        await tx`delete from teacher_classes where teacher_id = ${userId} and not (class_id = any(${classIds}::int[]))`;
        await tx`
          insert into teacher_classes (teacher_id, class_id)
          select ${userId}, id from classes where id = any(${classIds}::int[]) and school_id = ${admin.schoolId}
          on conflict do nothing`;
      }
      if (person.role === "PARENT") {
        const studentIds = ids(fd, "studentIds");
        await tx`delete from parent_students where parent_id = ${userId} and not (student_id = any(${studentIds}::int[]))`;
        await tx`
          insert into parent_students (parent_id, student_id)
          select ${userId}, id from students where id = any(${studentIds}::int[]) and school_id = ${admin.schoolId}
          on conflict do nothing`;
      }
    });
  } catch (e) {
    if (isUniqueViolation(e)) return { error: "Someone else already uses that email." };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: true, at: Date.now() };
}

export async function deletePerson(userId: number) {
  const admin = await requireUser(["ADMIN"]);
  if (userId === admin.id) throw new Error("You can't remove your own account.");
  // Their posts are deleted with them, so remove those posts' photos too.
  const photos = await sql<{ image: string }[]>`
    select image from posts where author_id = ${userId} and school_id = ${admin.schoolId} and image is not null`;
  await sql`delete from users where id = ${userId} and school_id = ${admin.schoolId}`;
  await deleteImages(photos.map((p) => imageName(p.image)));
  revalidatePath("/", "layout");
}

// ---------- Admin: classes & students ----------

export async function createClass(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireUser(["ADMIN"]);
  const name = str(fd, "name");
  if (!name) return { error: "Enter a class name." };
  try {
    await sql`insert into classes (school_id, name) values (${admin.schoolId}, ${name})`;
  } catch (e) {
    if (isUniqueViolation(e)) return { error: "That class already exists." };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: true, at: Date.now() };
}

/** Admin: rename a class and choose who teaches it. */
export async function updateClass(classId: number, _: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireUser(["ADMIN"]);
  const name = str(fd, "name");
  if (!name) return { error: "Enter a class name." };
  if (name.length > 60) return { error: "Keep the name under 60 characters." };
  const teacherIds = ids(fd, "teacherIds");
  try {
    const done = await sql.begin(async (tx) => {
      const updated = await tx`update classes set name = ${name} where id = ${classId} and school_id = ${admin.schoolId} returning id`;
      if (!updated.length) return false;
      await tx`delete from teacher_classes where class_id = ${classId} and not (teacher_id = any(${teacherIds}::int[]))`;
      await tx`
        insert into teacher_classes (teacher_id, class_id)
        select id, ${classId} from users where id = any(${teacherIds}::int[]) and school_id = ${admin.schoolId} and role = 'TEACHER'
        on conflict do nothing`;
      return true;
    });
    if (!done) return { error: "This class no longer exists." };
  } catch (e) {
    if (isUniqueViolation(e)) return { error: "Another class already has that name." };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: true, at: Date.now() };
}

export async function deleteClass(classId: number) {
  const admin = await requireUser(["ADMIN"]);
  const photos = await sql<{ image: string }[]>`
    select image from posts where class_id = ${classId} and school_id = ${admin.schoolId} and image is not null`;
  await sql`delete from classes where id = ${classId} and school_id = ${admin.schoolId}`;
  await deleteImages(photos.map((p) => imageName(p.image)));
  revalidatePath("/", "layout");
}

export async function createStudent(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireUser(["ADMIN"]);
  const name = str(fd, "name");
  const classId = Number(str(fd, "classId"));
  if (!name) return { error: "Enter the student's name." };
  if (name.length > 80) return { error: "Keep the name under 80 characters." };
  const reg = readRegNo(fd);
  if ("error" in reg) return { error: reg.error };
  const [cls] = await sql`select id from classes where id = ${classId} and school_id = ${admin.schoolId}`;
  if (!cls) return { error: "Choose a class." };
  try {
    // A blank registration number is filled in by the database with the school's next number.
    await sql`insert into students (school_id, class_id, name, registration_number)
      values (${admin.schoolId}, ${classId}, ${name}, ${reg.value || null})`;
  } catch (e) {
    if (isUniqueViolation(e)) return { error: `Another student already has registration number ${reg.value}.` };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: true, at: Date.now() };
}

/** Admin: rename a student, move them to another class, and choose their parents. */
export async function updateStudent(studentId: number, _: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireUser(["ADMIN"]);
  const name = str(fd, "name");
  const classId = Number(str(fd, "classId"));
  if (!name) return { error: "Enter the student's name." };
  if (name.length > 80) return { error: "Keep the name under 80 characters." };
  const reg = readRegNo(fd);
  if ("error" in reg) return { error: reg.error };
  if (!reg.value) return { error: "Enter the registration number." };
  const [cls] = await sql`select id from classes where id = ${classId} and school_id = ${admin.schoolId}`;
  if (!cls) return { error: "Choose a class." };
  const parentIds = ids(fd, "parentIds");
  const done = await sql.begin(async (tx) => {
    const updated = await tx`
      update students set name = ${name}, class_id = ${classId}, registration_number = ${reg.value}
      where id = ${studentId} and school_id = ${admin.schoolId} returning id`;
    if (!updated.length) return false;
    await tx`delete from parent_students where student_id = ${studentId} and not (parent_id = any(${parentIds}::int[]))`;
    await tx`
      insert into parent_students (parent_id, student_id)
      select id, ${studentId} from users where id = any(${parentIds}::int[]) and school_id = ${admin.schoolId} and role = 'PARENT'
      on conflict do nothing`;
    return true;
  }).catch((e) => {
    if (isUniqueViolation(e)) return "taken" as const;
    throw e;
  });
  if (done === "taken") return { error: `Another student already has registration number ${reg.value}.` };
  if (!done) return { error: "This student is no longer in the school." };
  revalidatePath("/", "layout");
  return { ok: true, at: Date.now() };
}

export async function deleteStudent(studentId: number) {
  const admin = await requireUser(["ADMIN"]);
  await sql`delete from students where id = ${studentId} and school_id = ${admin.schoolId}`;
  revalidatePath("/", "layout");
}

// ---------- Admin: CSV import ----------

export type ImportState = {
  error?: string;
  stage?: "preview" | "done";
  kind?: ImportKind;
  csv?: string;
  plan?: ImportPlan;
  invited?: number;
  at?: number;
};

const MAX_CSV_BYTES = 2 * 1024 * 1024;

export async function importCsv(_: ImportState, fd: FormData): Promise<ImportState> {
  const admin = await requireUser(["ADMIN"]);
  const kind = (str(fd, "kind") === "teachers" ? "teachers" : "families") as ImportKind;

  let csv = String(fd.get("csv") ?? "");
  const file = fd.get("file");
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_CSV_BYTES) return { error: "That file is too big. Split it into files under 2 MB.", kind };
    csv = await file.text();
  }
  if (!csv.trim()) return { error: "Choose a CSV file or paste the rows.", kind };

  if (fd.get("confirm") !== "1") {
    const res = await previewImport(admin.schoolId, kind, csv);
    if ("error" in res) return { error: res.error, kind };
    return { stage: "preview", kind, csv, plan: trimRows(res.plan!), at: Date.now() };
  }

  const res = await runImport(admin.schoolId, kind, csv);
  if ("error" in res) return { error: res.error, kind };
  const created = res.created ?? [];
  const invite = fd.get("invite") === "on";
  if (invite && created.length) {
    const baseUrl = await appUrl();
    after(() => sendInvites(created, admin.name, baseUrl));
  }
  revalidatePath("/", "layout");
  return { stage: "done", kind, plan: trimRows(res.plan!), invited: invite ? created.length : 0, at: Date.now() };
}

/** Keep the response small: every error row, plus the first 100 good rows. */
function trimRows(plan: ImportPlan): ImportPlan {
  let ok = 0;
  return { ...plan, rows: plan.rows.filter((r) => r.status === "error" || ok++ < 100) };
}
