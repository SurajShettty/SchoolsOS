"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { db, tx, UPLOAD_DIR } from "./db";
import { createSession, destroySession, requireUser, type Role } from "./auth";
import { canSeePost, postableClasses, type PostType } from "./queries";

export type FormState = { error?: string; ok?: boolean; at?: number };

const str = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();

// ---------- Auth ----------

export async function login(_: FormState, fd: FormData): Promise<FormState> {
  const email = str(fd, "email").toLowerCase();
  const password = String(fd.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password." };

  const user = db.prepare("SELECT id, password_hash FROM users WHERE email = ?").get(email) as
    | { id: number; password_hash: string }
    | undefined;
  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    return { error: "That email and password don't match an account." };
  }
  await createSession(user.id);
  redirect("/");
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

export async function createPost(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser(["ADMIN", "TEACHER"]);

  const type = str(fd, "type") as PostType;
  if (!["UPDATE", "ANNOUNCEMENT", "EVENT"].includes(type)) return { error: "Pick a post type." };

  const title = str(fd, "title") || null;
  const body = str(fd, "body");
  if (!body) return { error: "Write something before posting." };
  if (body.length > 5000) return { error: "Posts can be up to 5,000 characters." };

  const audience = str(fd, "audience");
  let classId: number | null = null;
  if (audience && audience !== "school") {
    classId = Number(audience);
    if (!postableClasses(user).some((c) => c.id === classId)) {
      return { error: "You can't post to that class." };
    }
  }

  let eventAt: string | null = null;
  let eventLocation: string | null = null;
  if (type === "EVENT") {
    if (!title) return { error: "Events need a title." };
    const when = str(fd, "eventAt");
    const d = new Date(when);
    if (!when || isNaN(d.getTime())) return { error: "Choose a date and time for the event." };
    eventAt = d.toISOString().replace("T", " ").slice(0, 19);
    eventLocation = str(fd, "eventLocation") || null;
  }

  let image: string | null = null;
  const file = fd.get("image");
  if (file instanceof File && file.size > 0) {
    const ext = IMAGE_TYPES[file.type];
    if (!ext) return { error: "Images must be JPG, PNG, WebP or GIF." };
    if (file.size > MAX_IMAGE_BYTES) return { error: "Images can be up to 5 MB." };
    const name = crypto.randomBytes(12).toString("hex") + ext;
    await fs.writeFile(path.join(UPLOAD_DIR, name), Buffer.from(await file.arrayBuffer()));
    image = `/uploads/${name}`;
  }

  const pinned = user.role === "ADMIN" && fd.get("pinned") === "on" ? 1 : 0;

  db.prepare(
    `INSERT INTO posts (school_id, author_id, class_id, type, title, body, image, event_at, event_location, pinned)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(user.schoolId, user.id, classId, type, title, body, image, eventAt, eventLocation, pinned);

  revalidatePath("/", "layout");
  return { ok: true, at: Date.now() };
}

function getPostOwner(postId: number, schoolId: number) {
  return db.prepare("SELECT author_id, image FROM posts WHERE id = ? AND school_id = ?").get(postId, schoolId) as
    | { author_id: number; image: string | null }
    | undefined;
}

export async function deletePost(postId: number) {
  const user = await requireUser();
  const post = getPostOwner(postId, user.schoolId);
  if (!post) return;
  if (user.role !== "ADMIN" && post.author_id !== user.id) throw new Error("Not allowed");
  db.prepare("DELETE FROM posts WHERE id = ?").run(postId);
  if (post.image) {
    await fs.rm(path.join(UPLOAD_DIR, path.basename(post.image)), { force: true });
  }
  revalidatePath("/", "layout");
}

export async function togglePin(postId: number) {
  const user = await requireUser(["ADMIN"]);
  db.prepare("UPDATE posts SET pinned = 1 - pinned WHERE id = ? AND school_id = ?").run(postId, user.schoolId);
  revalidatePath("/", "layout");
}

export async function toggleLike(postId: number) {
  const user = await requireUser();
  if (!canSeePost(user, postId)) return;
  const removed = db.prepare("DELETE FROM post_likes WHERE post_id = ? AND user_id = ?").run(postId, user.id);
  if (removed.changes === 0) {
    db.prepare("INSERT INTO post_likes (post_id, user_id) VALUES (?, ?)").run(postId, user.id);
  }
  revalidatePath("/", "layout");
}

export async function addComment(postId: number, _: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!canSeePost(user, postId)) return { error: "Post not found." };
  const body = str(fd, "body");
  if (!body) return { error: "Write a comment first." };
  if (body.length > 1000) return { error: "Comments can be up to 1,000 characters." };
  db.prepare("INSERT INTO comments (post_id, user_id, body) VALUES (?, ?, ?)").run(postId, user.id, body);
  revalidatePath("/", "layout");
  return { ok: true, at: Date.now() };
}

export async function deleteComment(commentId: number) {
  const user = await requireUser();
  const row = db
    .prepare(
      `SELECT c.user_id FROM comments c JOIN posts p ON p.id = c.post_id
       WHERE c.id = ? AND p.school_id = ?`,
    )
    .get(commentId, user.schoolId) as { user_id: number } | undefined;
  if (!row) return;
  if (user.role !== "ADMIN" && row.user_id !== user.id) throw new Error("Not allowed");
  db.prepare("DELETE FROM comments WHERE id = ?").run(commentId);
  revalidatePath("/", "layout");
}

// ---------- Admin: people ----------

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
  if (password.length < 8) return { error: "Passwords need at least 8 characters." };
  if (db.prepare("SELECT 1 FROM users WHERE email = ?").get(email)) {
    return { error: "Someone already uses that email." };
  }

  const hash = await bcrypt.hash(password, 10);
  const classIds = ids(fd, "classIds");
  const studentIds = ids(fd, "studentIds");

  tx(() => {
    const uid = Number(
      db
        .prepare("INSERT INTO users (school_id, name, email, password_hash, role, title) VALUES (?, ?, ?, ?, ?, ?)")
        .run(admin.schoolId, name, email, hash, role, title).lastInsertRowid,
    );
    if (role === "TEACHER") {
      const link = db.prepare(
        "INSERT INTO teacher_classes (teacher_id, class_id) SELECT ?, id FROM classes WHERE id = ? AND school_id = ?",
      );
      for (const cid of classIds) link.run(uid, cid, admin.schoolId);
    }
    if (role === "PARENT") {
      const link = db.prepare(
        "INSERT INTO parent_students (parent_id, student_id) SELECT ?, id FROM students WHERE id = ? AND school_id = ?",
      );
      for (const sid of studentIds) link.run(uid, sid, admin.schoolId);
    }
  });

  revalidatePath("/admin", "layout");
  return { ok: true, at: Date.now() };
}

export async function deletePerson(userId: number) {
  const admin = await requireUser(["ADMIN"]);
  if (userId === admin.id) throw new Error("You can't remove your own account.");
  db.prepare("DELETE FROM users WHERE id = ? AND school_id = ?").run(userId, admin.schoolId);
  revalidatePath("/", "layout");
}

// ---------- Admin: classes & students ----------

export async function createClass(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireUser(["ADMIN"]);
  const name = str(fd, "name");
  if (!name) return { error: "Enter a class name." };
  if (db.prepare("SELECT 1 FROM classes WHERE school_id = ? AND name = ? COLLATE NOCASE").get(admin.schoolId, name)) {
    return { error: "That class already exists." };
  }
  db.prepare("INSERT INTO classes (school_id, name) VALUES (?, ?)").run(admin.schoolId, name);
  revalidatePath("/", "layout");
  return { ok: true, at: Date.now() };
}

export async function deleteClass(classId: number) {
  const admin = await requireUser(["ADMIN"]);
  db.prepare("DELETE FROM classes WHERE id = ? AND school_id = ?").run(classId, admin.schoolId);
  revalidatePath("/", "layout");
}

export async function createStudent(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireUser(["ADMIN"]);
  const name = str(fd, "name");
  const classId = Number(str(fd, "classId"));
  if (!name) return { error: "Enter the student's name." };
  const cls = db.prepare("SELECT id FROM classes WHERE id = ? AND school_id = ?").get(classId, admin.schoolId);
  if (!cls) return { error: "Choose a class." };
  db.prepare("INSERT INTO students (school_id, class_id, name) VALUES (?, ?, ?)").run(admin.schoolId, classId, name);
  revalidatePath("/", "layout");
  return { ok: true, at: Date.now() };
}

export async function deleteStudent(studentId: number) {
  const admin = await requireUser(["ADMIN"]);
  db.prepare("DELETE FROM students WHERE id = ? AND school_id = ?").run(studentId, admin.schoolId);
  revalidatePath("/", "layout");
}
