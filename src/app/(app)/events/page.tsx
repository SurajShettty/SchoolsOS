import { CalendarDays, Clock, MapPin, Users, Globe2, Plus, Palmtree } from "lucide-react";
import Link from "next/link";
import { requireUser, type CurrentUser } from "@/lib/auth";
import { appUrl } from "@/lib/email";
import { EventActions } from "@/components/event-actions";
import { eventTimeline, type PostView } from "@/lib/queries";
import { eventParts } from "@/lib/format";
import { currentMeetings } from "@/lib/meetings";
import { MeetingCard } from "@/components/meeting-card";
import { calendarToken, feedUrl, listHolidays, type Holiday } from "@/lib/school-calendar";
import { deleteHoliday } from "@/lib/calendar-actions";
import { HolidayForm, SubscribeCalendar } from "@/components/school-calendar";
import { ConfirmDelete } from "@/components/admin/confirm-button";

export default async function EventsPage() {
  const user = await requireUser();
  const [{ upcoming, past }, meetings, holidays, token] = await Promise.all([
    eventTimeline(user),
    currentMeetings(user),
    listHolidays(user.schoolId),
    calendarToken(user.id),
  ]);
  const staff = user.role !== "PARENT";
  const admin = user.role === "ADMIN";
  const now = new Date().getTime();
  const baseUrl = await appUrl();
  const host = new URL(baseUrl).hostname;
  const reachable = !(host === "localhost" || host.startsWith("127.") || host.endsWith(".local") || /^(10|192\.168)\./.test(host));

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6 lg:py-10">
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Events</h1>
      <p className="mt-1 text-sm text-slate-500">Everything coming up at school, in date order.</p>

      <SubscribeCalendar httpsUrl={feedUrl(baseUrl, token)} schoolName={user.schoolName} reachable={reachable} />

      {(admin || holidays.length > 0) && (
        <section aria-labelledby="holidays-heading" className="mt-6">
          <h2 id="holidays-heading" className="text-sm font-semibold text-slate-700">Holidays</h2>
          {holidays.length > 0 ? (
            <ul className="card mt-3 divide-y divide-slate-100">
              {holidays.map((h) => (
                <li key={h.id} className="flex items-center gap-3 px-4 py-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                    <Palmtree className="h-4 w-4" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-900">{h.name}</p>
                    <p className="text-xs text-slate-500">{holidayDates(h)}</p>
                  </div>
                  {admin && (
                    <ConfirmDelete
                      action={deleteHoliday.bind(null, h.id)}
                      message={`Remove the holiday "${h.name}"? It disappears from everyone's subscribed calendars too.`}
                      label={`Remove holiday ${h.name}`}
                    />
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-slate-500">No holidays added yet. Add them here and they appear in everyone&apos;s calendar.</p>
          )}
          {admin && <HolidayForm />}
        </section>
      )}

      {(staff || meetings.length > 0) && (
        <section aria-labelledby="ptm-heading" className="mt-6">
          <div className="flex items-center justify-between gap-3">
            <h2 id="ptm-heading" className="text-sm font-semibold text-slate-700">Parent–teacher meetings</h2>
            {staff && (
              <Link href="/meetings/new" className="btn bg-white px-3 py-1.5 text-sm text-brand-700 ring-1 ring-slate-200 hover:bg-brand-50">
                <Plus className="h-4 w-4" /> Set up meetings
              </Link>
            )}
          </div>
          {meetings.length > 0 ? (
            <ul className="mt-3 space-y-3">
              {meetings.map((m) => (
                <li key={m.id}><MeetingCard meeting={m} now={now} timeZone={user.schoolTimeZone} viewer={staff ? "staff" : "parent"} /></li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-slate-500">Offer bookable times and parents pick one for each child.</p>
          )}
        </section>
      )}

      {upcoming.length === 0 ? (
        <div className="card mt-6 flex flex-col items-center px-6 py-16 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
            <CalendarDays className="h-6 w-6" />
          </span>
          <p className="mt-4 font-medium text-slate-900">No upcoming events</p>
          <p className="mt-1 text-sm text-slate-500">When the school schedules something, it will show up here.</p>
        </div>
      ) : (
        <ul className="mt-6 space-y-3">
          {upcoming.map((e) => (
            <EventRow key={e.id} event={e} viewer={user} baseUrl={baseUrl} />
          ))}
        </ul>
      )}

      {past.length > 0 && (
        <>
          <h2 className="mt-10 text-sm font-semibold text-slate-500">Past events</h2>
          <ul className="mt-3 space-y-3 opacity-70">
            {past.map((e) => (
              <EventRow key={e.id} event={e} viewer={user} baseUrl={baseUrl} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

// en-GB puts a comma after the weekday only when there's a year ("Fri, 15 Jan 2027"); drop it so both ends match.
const dayFmt = (d: string, o: Intl.DateTimeFormatOptions) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { ...o, timeZone: "UTC" }).replace(",", "");

/** "Mon 20 Oct", or "Mon 20 – Fri 24 Oct 2027" for a range (the year when it isn't this one's). */
function holidayDates(h: Holiday) {
  const days = Math.round((Date.parse(h.endsOn) - Date.parse(h.startsOn)) / 864e5) + 1;
  const sameYear = h.startsOn.slice(0, 4) === h.endsOn.slice(0, 4);
  const start = dayFmt(h.startsOn, { weekday: "short", day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) });
  const end = dayFmt(h.endsOn, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  return days === 1 ? end : `${start} – ${end} · ${days} days`;
}

function EventRow({ event, viewer, baseUrl }: { event: PostView; viewer: CurrentUser; baseUrl: string }) {
  const p = eventParts(event.eventAt!, event.timeZone, event.eventEndAt);
  return (
    <li className="card flex gap-4 p-4 sm:p-5">
      <div className="flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-2xl bg-emerald-50 text-center">
        <span className="text-[11px] font-semibold tracking-wider text-emerald-600">{p.month}</span>
        <span className="text-2xl leading-none font-semibold text-slate-900">{p.day}</span>
      </div>
      <div className="min-w-0 flex-1">
        <h3 className="font-semibold text-slate-900">
          <Link href={`/posts/${event.id}`} className="hover:text-brand-700">{event.title}</Link>
        </h3>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" />{p.weekday}, {p.range}</span>
          {event.eventLocation && (
            <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{event.eventLocation}</span>
          )}
          <span className="inline-flex items-center gap-1">
            {event.className ? <Users className="h-3.5 w-3.5" /> : <Globe2 className="h-3.5 w-3.5" />}
            {event.className ?? "Whole school"}
          </span>
        </div>
        <p className="mt-2 line-clamp-2 text-sm text-slate-600">{event.body}</p>
        {event.rsvp && (
          <EventActions
            postId={event.id}
            rsvp={event.rsvp}
            canRespond={viewer.id !== event.author.id}
            canSeeResponses={viewer.role === "ADMIN" || viewer.id === event.author.id}
            calendar={{
              id: event.id,
              title: event.title ?? "School event",
              description: event.body,
              location: event.eventLocation,
              start: event.eventAt!,
              end: event.eventEndAt ?? undefined,
              url: `${baseUrl}/posts/${event.id}`,
              schoolName: viewer.schoolName,
            }}
          />
        )}
      </div>
    </li>
  );
}
