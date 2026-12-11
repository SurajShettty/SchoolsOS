"use server";

import { cookies } from "next/headers";
import { getCurrentUser, SESSION_COOKIE } from "./auth";
import { sql } from "./db";
import { isPushEndpoint, pushPublicKey, sendPushTo } from "./push";

/** A browser PushSubscription, as `subscription.toJSON()` gives it. */
export type DeviceSubscription = { endpoint?: string; keys?: { p256dh?: string; auth?: string } };

const KEY = /^[A-Za-z0-9_-]{16,200}={0,2}$/;

function parse(sub: DeviceSubscription) {
  const endpoint = typeof sub?.endpoint === "string" ? sub.endpoint : "";
  const p256dh = sub?.keys?.p256dh ?? "";
  const auth = sub?.keys?.auth ?? "";
  if (endpoint.length > 1000 || !isPushEndpoint(endpoint) || !KEY.test(p256dh) || !KEY.test(auth)) return null;
  return { endpoint, p256dh, auth };
}

async function sessionToken() {
  return (await cookies()).get(SESSION_COOKIE)?.value ?? null;
}

/** Turn notifications on for this device, for the signed-in person. */
export async function enablePush(sub: DeviceSubscription): Promise<{ ok?: true; error?: string }> {
  const user = await getCurrentUser();
  const token = await sessionToken();
  if (!user || !token) return { error: "Please sign in again." };
  if (!pushPublicKey()) return { error: "Notifications aren't set up on this server." };
  const s = parse(sub);
  if (!s) return { error: "This browser gave an address we can't send notifications to." };
  // One row per device: if someone else turned it on here before, it's now this person's.
  await sql`
    insert into push_subscriptions (endpoint, user_id, session_token, p256dh, auth)
    values (${s.endpoint}, ${user.id}, ${token}, ${s.p256dh}, ${s.auth})
    on conflict (endpoint) do update
      set user_id = excluded.user_id, session_token = excluded.session_token,
          p256dh = excluded.p256dh, auth = excluded.auth, created_at = now()`;
  return { ok: true };
}

/**
 * Whether this device gets the signed-in person's notifications. If they turned them on here
 * before and have since signed out and back in, this picks them up again. It never turns
 * notifications on for someone else who signs in on the same device.
 */
export async function syncPush(sub: DeviceSubscription | null): Promise<boolean> {
  const user = await getCurrentUser();
  const token = await sessionToken();
  const s = sub && parse(sub);
  if (!user || !token || !s) return false;
  const rows = await sql`
    update push_subscriptions set session_token = ${token}, p256dh = ${s.p256dh}, auth = ${s.auth}
    where endpoint = ${s.endpoint} and user_id = ${user.id}
    returning 1`;
  return rows.length > 0;
}

/** Turn notifications off for this device. */
export async function disablePush(endpoint: string): Promise<void> {
  const user = await getCurrentUser();
  if (!user || typeof endpoint !== "string") return;
  await sql`delete from push_subscriptions where endpoint = ${endpoint} and user_id = ${user.id}`;
}

/** Send a test notification to this device. */
export async function testPush(endpoint: string): Promise<{ ok?: true; error?: string }> {
  const user = await getCurrentUser();
  if (!user || typeof endpoint !== "string") return { error: "Please sign in again." };
  const [sub] = await sql<{ endpoint: string; user_id: number; p256dh: string; auth: string }[]>`
    select endpoint, user_id, p256dh, auth from push_subscriptions where endpoint = ${endpoint} and user_id = ${user.id}`;
  if (!sub) return { error: "Notifications are off on this device." };
  const ok = await sendPushTo(sub, {
    title: "Notifications are on",
    body: `You'll hear about new posts from ${user.schoolName} here.`,
    url: "/settings",
    tag: "test",
  });
  return ok ? { ok: true } : { error: "The notification couldn't be sent. Try turning notifications off and on again." };
}
