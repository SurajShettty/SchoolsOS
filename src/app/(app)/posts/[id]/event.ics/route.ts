import { getCurrentUser } from "@/lib/auth";
import { getFeed } from "@/lib/queries";
import { buildIcs, icsFileName } from "@/lib/calendar";

/** Download an event as an .ics file (Apple Calendar, Outlook, and most other calendar apps). */
export async function GET(req: Request, ctx: RouteContext<"/posts/[id]/event.ics">) {
  const user = await getCurrentUser();
  if (!user) return new Response("Sign in to add this event to your calendar.", { status: 401 });
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id <= 0) return new Response("Not found", { status: 404 });

  // getFeed applies the normal visibility rules.
  const [post] = await getFeed(user, { postId: id });
  if (!post || post.type !== "EVENT" || !post.eventAt) return new Response("Not found", { status: 404 });

  const origin = new URL(req.url).origin;
  const ics = buildIcs(
    {
      id: post.id,
      title: post.title ?? "School event",
      description: post.body,
      location: post.eventLocation,
      start: post.eventAt,
      end: post.eventEndAt ?? undefined,
      url: `${process.env.APP_URL?.replace(/\/$/, "") ?? origin}/posts/${post.id}`,
      schoolName: user.schoolName,
    },
    new URL(origin).hostname,
  );
  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${icsFileName(post.title ?? "event")}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
