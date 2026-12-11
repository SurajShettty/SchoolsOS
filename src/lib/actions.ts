"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { cookies } from "next/headers";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import { sql, uploadImage, deleteImages } from "./db";
import { createSession, destroySession, getCurrentUser, requireUser, SESSION_COOKIE, type Role } from "./auth";
import { canSeePost, postableClasses, postAudience, postReceipts, type PostType, type ReceiptView } from "./queries";
import { appUrl, postEmail, resetEmail, sendEmails, type PostEmailInfo } from "./email";
import { consumeToken, createPasswordToken } from "./tokens";
import { buildInvites, sendInvites } from "./invites";
import { previewImport, runImport, type ImportKind, type ImportPlan } from "./csv-import";

export type FormState = { error?: string; ok?: boolean; at?: number; invited?: boolean };

const str = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();

/** Postgres unique-constraint violation. */
const isUniqueViolation = (e: unknown) => (e as { code?: string })?.code === "23505";

// ---------- Auth ----------

export async function login(_: FormState, fd: FormData): Promise<FormState> {
  const email = str(fd, "email").toLowerCase();
  const password = String(fd.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password." };

  const [user] = await sql<{ id: number; password_hash: string }[]>`
    select id, password_hash from users where lower(email) = ${email}`;
  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    return { error: "That email and password don't match an account." };
  }
  await createSession(user.id);
  redirect(safeNext(str(fd, "next")));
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

type PostContent = { title: string | null; body: string; eventAt: Date | null; eventLocation: string | null };

/** Validate the text and event fields shared by new and edited posts. */
function readPostContent(fd: FormData, type: PostType): PostContent | { error: string } {
  const title = str(fd, "title") || null;
  const body = str(fd, "body");
  if (!body) return { error: "Write something before posting." };
  if (body.length > 5000) return { error: "Posts can be up to 5,000 characters." };
  if (title && title.length > 120) return { error: "Titles can be up to 120 characters." };

  let eventAt: Date | null = null;
  let eventLocation: string | null = null;
  if (type === "EVENT") {
    if (!title) return { error: "Events need a title." };
    const when = str(fd, "eventAt");
    eventAt = new Date(when);
    if (!when || isNaN(eventAt.getTime())) return { error: "Choose a date and time for the event." };
    eventLocation = str(fd, "eventLocation") || null;
  }
  return { title, body, eventAt, eventLocation };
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
  if (!["UPDATE", "ANNOUNCEMENT", "EVENT"].includes(type)) return { error: "Pick a post type." };

  const content = readPostContent(fd, type);
  if ("error" in content) return content;
  const { title, body, eventAt, eventLocation } = content;

  const audience = str(fd, "audience");
  let classId: number | null = null;
  if (audience && audience !== "school") {
    classId = Number(audience);
    if (!(await postableClasses(user)).some((c) => c.id === classId)) {
      return { error: "You can't post to that class." };
    }
  }

  const image = await storeImage(fd);
  if (image && typeof image === "object") return image;

  const pinned = user.role === "ADMIN" && fd.get("pinned") === "on";

  const [created] = await sql<{ id: number }[]>`
    insert into posts (school_id, author_id, class_id, type, title, body, image, event_at, event_location, pinned)
    values (${user.schoolId}, ${user.id}, ${classId}, ${type}, ${title}, ${body}, ${image}, ${eventAt}, ${eventLocation}, ${pinned})
    returning id`;

  const baseUrl = await appUrl();
  const className = classId ? ((await postableClasses(user)).find((c) => c.id === classId)?.name ?? null) : null;
  const info: PostEmailInfo = { id: created!.id, type, title, body, authorName: user.name, className, eventAt, eventLocation };
  // Email the audience after responding, so posting stays fast.
  after(async () => {
    const important = type !== "UPDATE";
    const recipients = (await postAudience(info.id)).filter(
      (u) => u.id !== user.id && (u.notify === "all" || (u.notify === "important" && important)),
    );
    await sendEmails(
      recipients.map((u) => postEmail({ to: u.email, post: info, schoolName: user.schoolName, schoolId: user.schoolId, baseUrl })),
    );
  });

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
  const [post] = await sql<{ author_id: number; type: PostType; image: string | null }[]>`
    select author_id, type, image from posts where id = ${postId} and school_id = ${user.schoolId}`;
  if (!post) return { error: "This post no longer exists." };
  if (user.role !== "ADMIN" && post.author_id !== user.id) return { error: "Only the author or an admin can edit this post." };

  const content = readPostContent(fd, post.type);
  if ("error" in content) return content;

  // Photo: keep it, remove it, or replace it with a new upload.
  const uploaded = await storeImage(fd);
  if (uploaded && typeof uploaded === "object") return uploaded;
  const removeImage = fd.get("removeImage") === "on";
  const image = uploaded ?? (removeImage ? null : post.image);

  const { title, body, eventAt, eventLocation } = content;
  await sql`
    update posts set title = ${title}, body = ${body}, event_at = ${eventAt}, event_location = ${eventLocation},
                     image = ${image}, edited_at = now()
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

export async function toggleLike(postId: number) {
  const user = await requireUser();
  if (!(await canSeePost(user, postId))) return;
  const removed = await sql`delete from post_likes where post_id = ${postId} and user_id = ${user.id}`;
  if (removed.count === 0) {
    await sql`insert into post_likes (post_id, user_id) values (${postId}, ${user.id}) on conflict do nothing`;
  }
  revalidatePath("/", "layout");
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

/** Email the parents who haven't seen a post yet. Author or admin only; at most every 12 hours. */
export async function remindUnread(postId: number): Promise<FormState> {
  const user = await requireUser(["ADMIN", "TEACHER"]);
  const [post] = await sql<
    { author_id: number; author_name: string; type: PostType; title: string | null; body: string; class_name: string | null;
      event_at: Date | null; event_location: string | null; last_reminder_at: Date | null }[]
  >`
    select p.author_id, u.name as author_name, p.type, p.title, p.body, c.name as class_name, p.event_at, p.event_location, p.last_reminder_at
    from posts p join users u on u.id = p.author_id left join classes c on c.id = p.class_id
    where p.id = ${postId} and p.school_id = ${user.schoolId}`;
  if (!post) return { error: "Post not found." };
  if (user.role !== "ADMIN" && post.author_id !== user.id) return { error: "Only the author or an admin can send reminders." };
  if (post.last_reminder_at && Date.now() - post.last_reminder_at.getTime() < REMINDER_GAP_HOURS * 3600_000) {
    return { error: `A reminder already went out in the last ${REMINDER_GAP_HOURS} hours.` };
  }

  const { notSeen } = await postReceipts(postId);
  if (!notSeen.length) return { error: "Every parent has already seen this." };
  const ids = notSeen.map((p) => p.id);
  const people = await sql<{ email: string }[]>`select email from users where id = any(${ids}::int[])`;

  await sql`update posts set last_reminder_at = now() where id = ${postId}`;
  const baseUrl = await appUrl();
  const info: PostEmailInfo = {
    id: postId, type: post.type, title: post.title, body: post.body, authorName: post.author_name,
    className: post.class_name, eventAt: post.event_at, eventLocation: post.event_location,
  };
  after(() =>
    sendEmails(
      people.map((p) =>
        postEmail({ to: p.email, post: info, schoolName: user.schoolName, schoolId: user.schoolId, baseUrl, reminder: true }),
      ),
    ),
  );
  revalidatePath("/", "layout");
  return { ok: true, at: Date.now() };
}

// ---------- Admin: people ----------

/** Admin: email someone a fresh set-your-password link (lost invite, forgotten password). */
export async function sendPasswordLink(userId: number): Promise<FormState> {
  const admin = await requireUser(["ADMIN"]);
  const [u] = await sql`select id from users where id = ${userId} and school_id = ${admin.schoolId}`;
  if (!u) return { error: "Person not found." };
  const messages = await buildInvites([userId], admin.name, await appUrl());
  after(() => sendEmails(messages));
  revalidatePath("/admin/people");
  return { ok: true, at: Date.now() };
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
  const [cls] = await sql`select id from classes where id = ${classId} and school_id = ${admin.schoolId}`;
  if (!cls) return { error: "Choose a class." };
  await sql`insert into students (school_id, class_id, name) values (${admin.schoolId}, ${classId}, ${name})`;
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
