import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import crypto from "node:crypto";
import { sql } from "./db";
import { validTimeZone } from "./format";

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
  /** IANA zone of the school; "today" for absences means today there. */
  schoolTimeZone: string;
  mustChangePassword: boolean;
  notify: "all" | "important" | "none";
};

export async function createSession(userId: number) {
  const token = crypto.randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await sql`insert into sessions (token, user_id, expires_at) values (${token}, ${userId}, ${expires})`;
  await sql`update users set last_seen_at = now() where id = ${userId}`;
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
  if (token) await sql`delete from sessions where token = ${token}`;
  store.delete(SESSION_COOKIE);
}

/** The signed-in user, or null. Cached per request. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const [row] = await sql<
    { id: number; school_id: number; name: string; email: string; role: Role; title: string | null; school_name: string; tagline: string | null; school_tz: string | null; must_change_password: boolean; notify: "all" | "important" | "none"; seen_recently: boolean }[]
  >`
    select u.id, u.school_id, u.name, u.email, u.role, u.title, u.must_change_password, u.notify, s.name as school_name, s.tagline, s.time_zone as school_tz,
           coalesce(u.last_seen_at > now() - interval '10 minutes', false) as seen_recently
    from sessions se
    join users u on u.id = se.user_id
    join schools s on s.id = u.school_id
    where se.token = ${token} and se.expires_at > now()`;
  if (!row) return null;
  // Remember when they were last here, at most every 10 minutes; don't hold up the page for it.
  if (!row.seen_recently) {
    sql`update users set last_seen_at = now() where id = ${row.id}`.catch((e) => console.error("last_seen_at:", e));
  }
  return {
    id: row.id,
    schoolId: row.school_id,
    name: row.name,
    email: row.email,
    role: row.role,
    title: row.title || null,
    schoolName: row.school_name,
    schoolTagline: row.tagline || null,
    schoolTimeZone: validTimeZone(row.school_tz) ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    mustChangePassword: row.must_change_password,
    notify: row.notify,
  };
});

/** The signed-in user; sends anyone else to the login page. */
export async function requireUser(roles?: Role[]): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (roles && !roles.includes(user.role)) redirect("/");
  return user;
}
