import { getCurrentUser } from "@/lib/auth";
import { meetingDetail } from "@/lib/meetings";
import { buildIcs, icsFileName } from "@/lib/calendar";

/** A parent's booked meeting time as an .ics file (Apple Calendar, Outlook…). */
export async function GET(req: Request, ctx: RouteContext<"/meetings/[id]/booking.ics">) {
  const user = await getCurrentUser();
  if (!user) return new Response("Sign in to add this meeting to your calendar.", { status: 401 });
  const id = Number((await ctx.params).id);
  const studentId = Number(new URL(req.url).searchParams.get("student"));
  if (!Number.isInteger(id) || id <= 0) return new Response("Not found", { status: 404 });

  const meeting = await meetingDetail(user, id);
  const child = meeting?.myChildren.find((c) => c.studentId === studentId);
  if (!meeting || !child?.slot) return new Response("Not found", { status: 404 });

  const origin = new URL(req.url).origin;
  const title = `Meeting with ${meeting.organizer.name} about ${child.name}`;
  const ics = buildIcs(
    {
      id: child.slot.id,
      kind: "meeting-slot",
      title,
      description: `${meeting.title} (${meeting.className})`,
      location: meeting.location,
      start: child.slot.startsAt,
      end: child.slot.endsAt,
      url: `${process.env.APP_URL?.replace(/\/$/, "") ?? origin}/meetings/${meeting.id}`,
      schoolName: user.schoolName,
    },
    new URL(origin).hostname,
  );
  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${icsFileName(title)}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
