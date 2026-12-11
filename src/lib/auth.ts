import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import crypto from "node:crypto";
import { db } from "./db";

export const SESSION_COOKIE = "sos_session";
const SESSION_DAYS = 30;

export type Role = "ADMIN" | "TEACHER" | "PARENT";

export type CurrentUser = {
  id: number;
  schoolId: number;
  name: string;
  email: string;
  role: Role;
  title: string | null;
  schoolName: string;
  schoolTagline: string | null;
};

export async function createSession(userId: number) {
  const token = crypto.randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_DAYS * 86400_000);
  db.prepare("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)").run(
    token,
    userId,
    expires.toISOString(),
  );
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires,
  });
}

export async function destroySession() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
  store.delete(SESSION_COOKIE);
}

/** The signed-in user, or null. Cached per request. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const row = db
    .prepare(
      `SELECT u.id, u.school_id, u.name, u.email, u.role, u.title, s.name AS school_name, s.tagline,
              se.expires_at
       FROM sessions se
       JOIN users u ON u.id = se.user_id
       JOIN schools s ON s.id = u.school_id
       WHERE se.token = ?`,
    )
    .get(token) as Record<string, string | number | null> | undefined;
  if (!row || new Date(String(row.expires_at)) < new Date()) return null;
  return {
    id: Number(row.id),
    schoolId: Number(row.school_id),
    name: String(row.name),
    email: String(row.email),
    role: row.role as Role,
    title: (row.title as string) || null,
    schoolName: String(row.school_name),
    schoolTagline: (row.tagline as string) || null,
  };
});

/** The signed-in user; sends anyone else to the login page. */
export async function requireUser(roles?: Role[]): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (roles && !roles.includes(user.role)) redirect("/");
  return user;
}
