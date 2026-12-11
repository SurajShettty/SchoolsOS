import { timingSafeEqual } from "node:crypto";
import { publishDuePosts } from "@/lib/publish";
import { appUrl } from "@/lib/email";

/**
 * Sends the emails for scheduled posts that have gone live. (The posts themselves appear
 * on time regardless; this only notifies people.) Called every minute by the app's own
 * timer (src/instrumentation.ts) and, on serverless hosting, by an external cron.
 * Requires `Authorization: Bearer <CRON_SECRET>`.
 */
export async function GET(req: Request) {
  // Configured, or else the one the app's own timer made for this process (src/instrumentation.ts).
  const secret = process.env.CRON_SECRET || (globalThis as { __sosCronSecret?: string }).__sosCronSecret;
  const given = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  const ok = !!secret && given.length === secret.length && timingSafeEqual(Buffer.from(given), Buffer.from(secret));
  if (!ok) return new Response("Unauthorized", { status: 401 });

  const published = await publishDuePosts(await appUrl());
  return Response.json({ published });
}
