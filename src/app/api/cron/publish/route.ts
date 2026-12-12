import { timingSafeEqual } from "node:crypto";
import { publishDuePosts } from "@/lib/publish";
import { appUrl } from "@/lib/email";
import { sendMeetingReminders } from "@/lib/meeting-notify";
import { sendTimetableNotices } from "@/lib/timetable-notify";

/**
 * Sends the emails for scheduled posts that have gone live, day-before meeting reminders, and timetable change notices. (The posts themselves appear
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

  const baseUrl = await appUrl();
  const published = await publishDuePosts(baseUrl);
  // Also: day-before reminders for booked parent–teacher meetings.
  const reminded = await sendMeetingReminders(baseUrl);
  // And: settled timetable changes, to the class's teachers and parents.
  const timetables = await sendTimetableNotices(baseUrl);
  return Response.json({ published, reminded, timetables });
}
