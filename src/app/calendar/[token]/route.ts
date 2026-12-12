import { appUrl } from "@/lib/email";
import { calendarFeed } from "@/lib/school-calendar";

/**
 * A person's school calendar, for Google / Apple / Outlook to subscribe to.
 * No sign-in (calendar apps can't): the secret token in the address is the key.
 */
export async function GET(_: Request, ctx: RouteContext<"/calendar/[token]">) {
  const token = (await ctx.params).token.replace(/\.ics$/i, "");
  const base = await appUrl();
  const ics = await calendarFeed(token, base, new URL(base).hostname);
  if (!ics) return new Response("This calendar link has been reset or doesn't exist.", { status: 404 });
  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="school-calendar.ics"',
      "Cache-Control": "private, no-store",
      // The address is the secret: don't pass it on to other sites.
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex",
    },
  });
}
