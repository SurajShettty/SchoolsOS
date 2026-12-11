import "server-only";
import webpush from "web-push";
import { sql } from "./db";
import type { PostEmailInfo } from "./email";

/** What the service worker shows. `url` is opened when the notification is tapped. */
export type PushPayload = { title: string; body: string; url: string; tag?: string };

/** The public VAPID key the browser subscribes with, or null when push isn't set up. */
export function pushPublicKey(): string | null {
  return process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY ? process.env.VAPID_PUBLIC_KEY : null;
}

let ready: boolean | null = null;
function configure(): boolean {
  if (ready !== null) return ready;
  const pub = pushPublicKey();
  if (!pub) return (ready = false);
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:support@schoolsos.local", pub, process.env.VAPID_PRIVATE_KEY!);
  return (ready = true);
}

/**
 * Push services the browsers use. Subscriptions pointing anywhere else are refused, so a
 * signed-in user can't make the server send requests to an address of their choosing.
 */
const PUSH_HOSTS = ["fcm.googleapis.com", "push.services.mozilla.com", "notify.windows.com", "push.apple.com"];
export function isPushEndpoint(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    return u.protocol === "https:" && !u.port && PUSH_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith("." + h));
  } catch {
    return false;
  }
}

type Sub = { endpoint: string; user_id: number; p256dh: string; auth: string };
const CONCURRENCY = 50;

async function deliver(jobs: { sub: Sub; payload: PushPayload }[]): Promise<number> {
  const gone: string[] = [];
  let sent = 0;
  for (let i = 0; i < jobs.length; i += CONCURRENCY) {
    await Promise.all(
      jobs.slice(i, i + CONCURRENCY).map(async ({ sub, payload }) => {
        try {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            JSON.stringify(payload),
            { TTL: 2 * 86400, urgency: "normal", timeout: 10_000 },
          );
          sent++;
        } catch (e) {
          const status = (e as { statusCode?: number }).statusCode;
          // The browser unsubscribed or the subscription expired: forget it.
          if (status === 404 || status === 410) gone.push(sub.endpoint);
          else console.error(`Push to ${new URL(sub.endpoint).hostname} failed:`, status ?? e);
        }
      }),
    );
  }
  if (gone.length) await sql`delete from push_subscriptions where endpoint = any(${gone}::text[])`;
  return sent;
}

/**
 * Notify each user on every device where they turned notifications on and are still signed in.
 * Does nothing without VAPID keys. Never throws.
 */
export async function sendPush(messages: { userId: number; payload: PushPayload }[]): Promise<void> {
  if (!messages.length || !configure()) return;
  try {
    const ids = [...new Set(messages.map((m) => m.userId))];
    const subs = await sql<Sub[]>`
      select ps.endpoint, ps.user_id, ps.p256dh, ps.auth
      from push_subscriptions ps join sessions se on se.token = ps.session_token and se.expires_at > now()
      where ps.user_id = any(${ids}::int[])`;
    if (!subs.length) return;
    const byUser = new Map<number, Sub[]>();
    for (const s of subs) byUser.set(s.user_id, [...(byUser.get(s.user_id) ?? []), s]);
    const jobs = messages.flatMap((m) => (byUser.get(m.userId) ?? []).map((sub) => ({ sub, payload: m.payload })));
    const sent = await deliver(jobs);
    console.log(`🔔 [push] ${sent} of ${jobs.length} notification(s) delivered: "${messages[0].payload.title}"${messages.length > 1 ? " …" : ""}`);
  } catch (e) {
    console.error("Push notifications failed:", e);
  }
}

/** Send one test notification to a single device. */
export async function sendPushTo(sub: Sub, payload: PushPayload): Promise<boolean> {
  if (!configure()) return false;
  return (await deliver([{ sub, payload }])) === 1;
}

const TYPE_WORD = { UPDATE: "Update", ANNOUNCEMENT: "Announcement", EVENT: "Event", PERMISSION: "Permission needed", POLL: "Poll" } as const;
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n).trimEnd() + "…" : s);
const joinNames = (names: string[]) =>
  names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

/** The notification for a post, worded like its email. */
export function postPush(post: PostEmailInfo, opts: { reminder?: boolean; children?: string[] } = {}): PushPayload {
  const headline = post.title ?? `${TYPE_WORD[post.type]} from ${post.authorName}`;
  const prefix = opts.reminder
    ? post.needsConsent ? "Reminder, permission needed: " : "Reminder: "
    : post.needsConsent ? "Permission needed: " : post.type === "UPDATE" ? "" : `${TYPE_WORD[post.type]}: `;
  const body = post.needsConsent && opts.children?.length
    ? `Please answer yes or no for ${joinNames(opts.children)}.`
    : post.pollOptions?.length
      ? clip(`Tap to vote: ${post.pollOptions.join(" · ")}`, 140)
      : clip(post.body.replace(/\s+/g, " "), 140);
  return {
    title: clip(prefix + headline, 90),
    body: post.className ? `${post.className} · ${body}` : body,
    url: `/posts/${post.id}`,
    tag: `post-${post.id}`,
  };
}
