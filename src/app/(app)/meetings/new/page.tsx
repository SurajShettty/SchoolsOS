import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { postableClasses } from "@/lib/queries";
import { dayIn } from "@/lib/absence-meta";
import { MeetingForm } from "@/components/meeting-form";

export const metadata = { title: "Set up parent–teacher meetings" };

export default async function NewMeetingPage() {
  const user = await requireUser(["ADMIN", "TEACHER"]);
  const classes = await postableClasses(user);

  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 py-6 sm:px-6 lg:py-10">
      <Link href="/events" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="h-4 w-4" /> Events
      </Link>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Set up parent–teacher meetings</h1>
        <p className="mt-1 text-sm text-slate-500">
          Choose when you&rsquo;re free. Parents in the class are told straight away and each picks one time per child.
        </p>
      </div>
      {classes.length === 0 ? (
        <div className="card p-6 text-sm text-slate-600">You aren&rsquo;t assigned to a class yet. Ask an admin to add you to one.</div>
      ) : (
        <MeetingForm classes={classes} today={dayIn(user.schoolTimeZone)} timeZone={user.schoolTimeZone} />
      )}
    </div>
  );
}
