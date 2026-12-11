import Link from "next/link";
import { CalendarCheck2, ChevronRight, Handshake } from "lucide-react";
import type { MeetingSummary } from "@/lib/meetings";
import { slotLabel, spanLabel } from "@/lib/meeting-meta";

const first = (name: string) => name.split(" ")[0];

/** One parent–teacher meeting round: what parents need to do, or how bookings are going for staff. */
export function MeetingCard({ meeting: m, timeZone, viewer, now }: {
  meeting: MeetingSummary; timeZone: string; viewer: "parent" | "staff"; now: number;
}) {
  const needs = m.myChildren.filter((c) => !c.slot);
  const upcoming = m.myChildren.filter((c) => c.slot && Date.parse(c.slot.endsAt) > now);
  const ended = !!m.lastEnd && Date.parse(m.lastEnd) <= now;
  const action = viewer === "parent" && needs.length > 0 && m.freeAhead > 0;

  return (
    <Link
      href={`/meetings/${m.id}`}
      className={`card group flex items-start gap-4 p-4 transition hover:ring-brand-300 sm:p-5 ${action ? "ring-brand-200 bg-brand-50/40" : ""}`}
    >
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-violet-50 text-violet-600">
        <Handshake className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-slate-900 group-hover:text-brand-700">
          {action ? `Book a meeting for ${needs.map((c) => first(c.name)).join(" and ")}` : m.title}
        </p>
        <p className="mt-0.5 text-xs text-slate-500">
          {m.organizer.name} · {m.className} · {spanLabel(m.firstStart, m.lastEnd, timeZone)}
        </p>
        {viewer === "parent" ? (
          <div className="mt-2 space-y-1 text-sm">
            {upcoming.map((c) => (
              <p key={c.studentId} className="flex items-center gap-1.5 text-emerald-700">
                <CalendarCheck2 className="h-4 w-4 shrink-0" />
                {first(c.name)}: {slotLabel(c.slot!.startsAt, c.slot!.endsAt, timeZone)}
              </p>
            ))}
            {needs.length > 0 && !ended && (
              <p className={m.freeAhead > 0 ? "text-slate-600" : "text-amber-700"}>
                {m.freeAhead > 0
                  ? `${m.freeAhead} ${m.freeAhead === 1 ? "time" : "times"} left. Pick one that suits you.`
                  : "All times are taken. Message the teacher to arrange one."}
              </p>
            )}
          </div>
        ) : (
          <div className="mt-2 flex items-center gap-3">
            <div className="h-1.5 w-32 overflow-hidden rounded-full bg-slate-100" aria-hidden>
              <div className="h-full rounded-full bg-violet-500" style={{ width: `${m.total ? (m.booked / m.total) * 100 : 0}%` }} />
            </div>
            <span className="text-xs text-slate-600">{m.booked} of {m.total} booked{ended ? " · finished" : ""}</span>
          </div>
        )}
      </div>
      <ChevronRight className="mt-3 h-4 w-4 shrink-0 text-slate-300 group-hover:text-slate-500" />
    </Link>
  );
}
