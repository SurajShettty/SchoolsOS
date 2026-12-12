import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { sql } from "./db";

/**
 * Super admin sessions. Kept apart from school sign-in on purpose: a different table, a different
 * cookie (sent only to /platform pages), and shorter sessions, because this account sees every school.
 */
export const PLATFORM_COOKIE = "sos_platform_session";
const SESSION_HOURS = 12;
export const MAX_FAILED = 5;
export const LOCK_MINUTES = 15;

export type PlatformAdmin = { id: number; name: string; email: string };

/** Only a hash of the token is stored, so a copy of the database can't be used to sign in. */
const hashToken = (token: string) => crypto.createHash("sha256").update(token).digest("hex");

export async function createPlatformSession(adminId: number) {
  const token = crypto.randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_HOURS * 3600_000);
  await sql`delete from platform_sessions where admin_id = ${adminId} and expires_at < now()`;
  await sql`insert into platform_sessions (token_hash, admin_id, expires_at) values (${hashToken(token)}, ${adminId}, ${expires})`;
  await sql`update platform_admins set last_seen_at = now() where id = ${adminId}`;
  (await cookies()).set(PLATFORM_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/platform",
    expires,
  });
}

export async function destroyPlatformSession() {
  const store = await cookies();
  const token = store.get(PLATFORM_COOKIE)?.value;
  if (token) await sql`delete from platform_sessions where token_hash = ${hashToken(token)}`;
  store.delete({ name: PLATFORM_COOKIE, path: "/platform" });
}

export const getPlatformAdmin = cache(async (): Promise<PlatformAdmin | null> => {
  const token = (await cookies()).get(PLATFORM_COOKIE)?.value;
  if (!token) return null;
  const [row] = await sql<PlatformAdmin[]>`
    select a.id, a.name, a.email from platform_sessions s join platform_admins a on a.id = s.admin_id
    where s.token_hash = ${hashToken(token)} and s.expires_at > now()`;
  return row ?? null;
});

export async function requirePlatformAdmin(): Promise<PlatformAdmin> {
  const admin = await getPlatformAdmin();
  if (!admin) {
    const back = (await headers()).get("x-platform-path") ?? "";
    redirect(`/login?next=${encodeURIComponent(back.startsWith("/platform") ? back : "/platform")}`);
  }
  return admin;
}

/**
 * Super admin sign-in from the normal sign-in page. Starts a platform session on success.
 * null: no super admin has this email (only those emails get failures logged and locked).
 */
export async function tryPlatformSignIn(email: string, password: string): Promise<"ok" | "wrong" | { lockedMinutes: number } | null> {
  const [admin] = await sql<{ id: number; password_hash: string }[]>`
    select id, password_hash from platform_admins where lower(email) = ${email}`;
  if (!admin) return null;
  const locked = await platformLockMinutes(email);
  if (locked) return { lockedMinutes: locked };
  const ok = await bcrypt.compare(password, admin.password_hash);
  await recordPlatformAttempt(email, ok);
  if (!ok) {
    const nowLocked = await platformLockMinutes(email);
    return nowLocked ? { lockedMinutes: nowLocked } : "wrong";
  }
  await createPlatformSession(admin.id);
  return "ok";
}

/** Minutes left on a lockout after too many wrong passwords for this email, or 0. */
export async function platformLockMinutes(email: string): Promise<number> {
  const [r] = await sql<{ failed: number; oldest: Date | null }[]>`
    with recent as (
      select created_at from platform_login_attempts
      where lower(email) = ${email} and not succeeded and created_at > now() - make_interval(mins => ${LOCK_MINUTES})
        and created_at > coalesce((select max(created_at) from platform_login_attempts where lower(email) = ${email} and succeeded), '-infinity')
      order by created_at desc limit ${MAX_FAILED}
    )
    select count(*)::int as failed, min(created_at) as oldest from recent`;
  if (!r || r.failed < MAX_FAILED || !r.oldest) return 0;
  const until = r.oldest.getTime() + LOCK_MINUTES * 60_000;
  return Math.max(1, Math.ceil((until - Date.now()) / 60_000));
}

export async function recordPlatformAttempt(email: string, succeeded: boolean) {
  await sql`insert into platform_login_attempts (email, succeeded) values (${email}, ${succeeded})`;
  // Keep the log short.
  await sql`delete from platform_login_attempts where created_at < now() - interval '30 days'`;
}
