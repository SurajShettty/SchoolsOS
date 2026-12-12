import "server-only";
import crypto from "node:crypto";
import { sql } from "./db";

export type TokenPurpose = "invite" | "reset";

const TTL_HOURS: Record<TokenPurpose, number> = { invite: 24 * 7, reset: 1 };
const hash = (token: string) => crypto.createHash("sha256").update(token).digest("hex");

/**
 * Create a one-time password link token. Earlier unused tokens of the same kind stop working.
 * `hours` overrides how long it works (an admin's reset link lasts longer than a self-service one).
 */
export async function createPasswordToken(userId: number, purpose: TokenPurpose, hours = TTL_HOURS[purpose]): Promise<string> {
  const token = crypto.randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + hours * 3600_000);
  await sql.begin(async (tx) => {
    await tx`delete from password_tokens where user_id = ${userId} and purpose = ${purpose} and used_at is null`;
    await tx`insert into password_tokens (token_hash, user_id, purpose, expires_at)
             values (${hash(token)}, ${userId}, ${purpose}, ${expires})`;
  });
  return token;
}

export type TokenInfo = { userId: number; purpose: TokenPurpose; name: string; email: string };

/** Look up a token that is unused and unexpired. */
export async function findValidToken(token: string): Promise<TokenInfo | null> {
  if (!token || token.length > 100) return null;
  const [row] = await sql<{ user_id: number; purpose: TokenPurpose; name: string; email: string }[]>`
    select t.user_id, t.purpose, u.name, u.email from password_tokens t join users u on u.id = t.user_id
    where t.token_hash = ${hash(token)} and t.used_at is null and t.expires_at > now()`;
  return row ? { userId: row.user_id, purpose: row.purpose, name: row.name, email: row.email } : null;
}

/** Mark a token used. Returns false if it was already used or has expired (so it can't be used twice). */
export async function consumeToken(token: string): Promise<number | null> {
  const [row] = await sql<{ user_id: number }[]>`
    update password_tokens set used_at = now()
    where token_hash = ${hash(token)} and used_at is null and expires_at > now()
    returning user_id`;
  return row?.user_id ?? null;
}
