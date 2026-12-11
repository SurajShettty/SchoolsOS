import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarClock, MapPin, Timer, UserRound, Users } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { appUrl } from "@/lib/email";
import { meetingDetail } from "@/lib/meetings";
import { spanLabel } from "@/lib/meeting-meta";
import { SlotPicker, StaffSchedule } from "@/components/meetings";

export const metadata = { title: "Parent–teacher meetings" };

export default async function MeetingPage(props: PageProps<"/meetings/[id]">) {
  const user = await requireUser();
  const id = Number((await props.params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const meeting = await meetingDetail(user, id);
  if (!meeting) notFound();
  const tz = user.schoolTimeZone;
  const isParent = user.role === "PARENT";

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6 lg:py-10">
      <Link href="/events" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="h-4 w-4" /> Events
      </Link>
      <header>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{meeting.title}</h1>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-500">
          <span className="inline-flex items-center gap-1.5"><UserRound className="h-4 w-4" />{meeting.organizer.name}</span>
          <span className="inline-flex items-center gap-1.5"><Users className="h-4 w-4" />{meeting.className}</span>
          <span className="inline-flex items-center gap-1.5"><CalendarClock className="h-4 w-4" />{spanLabel(meeting.firstStart, meeting.lastEnd, tz)}</span>
          <span className="inline-flex items-center gap-1.5"><Timer className="h-4 w-4" />{meeting.slotMinutes} minutes each</span>
          {meeting.location && <span className="inline-flex items-center gap-1.5"><MapPin className="h-4 w-4" />{meeting.location}</span>}
        </div>
        {meeting.note && <p className="mt-3 rounded-xl bg-slate-50 p-3 text-sm whitespace-pre-line text-slate-700">{meeting.note}</p>}
      </header>

      {isParent ? (
        meeting.myChildren.length ? (
          <SlotPicker meeting={meeting} timeZone={tz} schoolName={user.schoolName} appUrl={await appUrl()} />
        ) : (
          <p className="card p-6 text-sm text-slate-600">None of your children are in {meeting.className}.</p>
        )
      ) : (
        <StaffSchedule meeting={meeting} timeZone={tz} />
      )}
    </div>
  );
}
