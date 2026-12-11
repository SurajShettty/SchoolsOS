"use client";

import { useState, useTransition } from "react";
import { Bell, CalendarCheck2, CalendarPlus, Check, Download, Loader2, Trash2, X } from "lucide-react";
import { bookSlot, cancelBooking, deleteMeeting, remindUnbooked, removeBooking } from "@/lib/meeting-actions";
import type { MeetingDetail, SlotView } from "@/lib/meetings";
import type { FormState } from "@/lib/actions";
import { byDay, slotLabel, timeOf } from "@/lib/meeting-meta";
import { googleCalendarUrl } from "@/lib/calendar";

function useAction() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const run = (fn: () => Promise<FormState & { sent?: number }>, ok?: (r: FormState & { sent?: number }) => string | null) =>
    start(async () => {
      setError(null);
      setDone(null);
      const res = await fn();
      if (res.error) setError(res.error);
      else if (ok) setDone(ok(res));
    });
  return { pending, error, done, run };
}

const first = (name: string) => name.split(" ")[0];

/** Parents: see your booking and pick or change a time, per child. */
export function SlotPicker({ meeting, timeZone, schoolName, appUrl }: {
  meeting: MeetingDetail; timeZone: string; schoolName: string; appUrl: string;
}) {
  const kids = meeting.myChildren;
  const [childId, setChildId] = useState(() => (kids.find((k) => !k.slot) ?? kids[0])?.studentId);
  const [picked, setPicked] = useState<SlotView | null>(null);
  const { pending, error, run } = useAction();
  const child = kids.find((k) => k.studentId === childId);
  const [now] = useState(() => Date.now());
  if (!child) return null;
  const booked = child.slot;

  const book = (slot: SlotView) =>
    run(async () => {
      const res = await bookSlot(slot.id, child.studentId);
      if (!res.error) setPicked(null);
      return res;
    });

  return (
    <section className="space-y-4" aria-label="Book a time">
      {kids.length > 1 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Which child">
          {kids.map((k) => (
            <button
              key={k.studentId}
              type="button"
              aria-pressed={k.studentId === childId}
              onClick={() => {
                setChildId(k.studentId);
                setPicked(null);
              }}
              className={`rounded-full px-3.5 py-2 text-sm font-medium ring-1 transition ${
                k.studentId === childId ? "bg-brand-600 text-white ring-brand-600" : "bg-white text-slate-700 ring-slate-200 hover:ring-slate-300"
              }`}
            >
              {first(k.name)} {k.slot ? <Check className="ml-1 inline h-3.5 w-3.5" aria-label="booked" /> : null}
            </button>
          ))}
        </div>
      )}

      {booked ? (
        <div className="rounded-2xl bg-emerald-50 p-4 ring-1 ring-emerald-100">
          <p className="flex items-center gap-2 text-sm font-semibold text-emerald-800">
            <CalendarCheck2 className="h-4 w-4" /> Booked for {first(child.name)}
          </p>
          <p className="mt-1 text-lg font-semibold text-slate-900">{slotLabel(booked.startsAt, booked.endsAt, timeZone)}</p>
          <p className="text-sm text-slate-600">
            With {meeting.organizer.name}
            {meeting.location ? ` · ${meeting.location}` : ""}
          </p>
          {Date.parse(booked.startsAt) > now && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <a
                href={googleCalendarUrl({
                  id: booked.id, kind: "meeting-slot", title: `Meeting with ${meeting.organizer.name} about ${child.name}`,
                  description: `${meeting.title} (${meeting.className})`, location: meeting.location,
                  start: booked.startsAt, end: booked.endsAt, url: `${appUrl}/meetings/${meeting.id}`, schoolName,
                })}
                target="_blank"
                rel="noopener noreferrer"
                className="btn bg-white px-3 py-1.5 text-xs text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100"
              >
                <CalendarPlus className="h-3.5 w-3.5" /> Google Calendar
              </a>
              <a
                href={`/meetings/${meeting.id}/booking.ics?student=${child.studentId}`}
                className="btn bg-white px-3 py-1.5 text-xs text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100"
              >
                <Download className="h-3.5 w-3.5" /> Apple / Outlook
              </a>
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  if (confirm(`Cancel ${first(child.name)}'s meeting? The time will be offered to other families.`)) run(() => cancelBooking(booked.id));
                }}
                className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-500 hover:bg-white hover:text-rose-600"
              >
                <X className="h-3.5 w-3.5" /> Cancel booking
              </button>
            </div>
          )}
        </div>
      ) : (
        <p className="font-medium text-slate-900">Pick a time for {first(child.name)}</p>
      )}
      {booked && Date.parse(booked.startsAt) > now && <p className="text-sm text-slate-500">To change it, pick another free time below.</p>}
      {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}

      {byDay(meeting.slots, (s) => s.startsAt, timeZone).map(({ day, items }) => (
        <div key={day}>
          <h3 className="mb-2 text-sm font-semibold text-slate-700">{day}</h3>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {items.map((s) => {
              const past = Date.parse(s.startsAt) <= now;
              const thisChild = s.student?.id === child.studentId;
              const otherChild = s.mine && !thisChild;
              const free = !s.taken && !past;
              return (
                <button
                  key={s.id}
                  type="button"
                  disabled={!free || pending}
                  aria-pressed={picked?.id === s.id || thisChild}
                  aria-label={`${timeOf(s.startsAt, timeZone)}${thisChild ? ", your booking" : otherChild ? `, booked for ${first(s.student!.name)}` : s.taken ? ", taken" : past ? ", passed" : ""}`}
                  onClick={() => setPicked(s)}
                  className={`rounded-xl px-2 py-2.5 text-sm font-medium ring-1 transition ${
                    thisChild
                      ? "bg-emerald-600 text-white ring-emerald-600"
                      : otherChild
                        ? "bg-brand-50 text-brand-700 ring-brand-200"
                        : picked?.id === s.id
                          ? "bg-brand-600 text-white ring-brand-600"
                          : free
                            ? "bg-white text-slate-800 ring-slate-200 hover:ring-brand-400"
                            : "cursor-not-allowed bg-slate-100 text-slate-400 line-through ring-slate-200"
                  }`}
                >
                  {timeOf(s.startsAt, timeZone)}
                  {otherChild && <span className="block text-[10px] font-normal">{first(s.student!.name)}</span>}
                </button>
              );
            })}
          </div>
          {picked && items.some((s) => s.id === picked.id) && (
            <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl bg-brand-50 p-3 ring-1 ring-brand-100" role="dialog" aria-label="Confirm time">
              <p className="min-w-0 flex-1 text-sm text-slate-800">
                {booked ? "Move" : "Book"} <strong>{slotLabel(picked.startsAt, picked.endsAt, timeZone)}</strong> for {first(child.name)}?
              </p>
              <div className="flex gap-2">
                <button type="button" onClick={() => setPicked(null)} className="btn bg-white px-3 text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50">
                  Not now
                </button>
                <button type="button" disabled={pending} onClick={() => book(picked)} className="btn-primary px-4">
                  {pending && <Loader2 className="h-4 w-4 animate-spin" />}
                  {booked ? "Move my booking" : "Book it"}
                </button>
              </div>
            </div>
          )}
        </div>
      ))}
      <p className="flex items-center gap-3 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-white ring-1 ring-slate-300" /> Free</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-slate-100 ring-1 ring-slate-200" /> Taken</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-emerald-600" /> Yours</span>
      </p>
    </section>
  );
}

/** Staff: who's booked when, who still has to book, and the organizer's controls. */
export function StaffSchedule({ meeting, timeZone }: { meeting: MeetingDetail; timeZone: string }) {
  const { pending, error, done, run } = useAction();
  const [now] = useState(() => Date.now());
  const withParents = meeting.unbooked.filter((u) => u.parents.length).length;

  return (
    <div className="space-y-6">
      <div className="card flex flex-wrap items-center gap-x-6 gap-y-3 p-4">
        <p className="text-sm text-slate-600">
          <strong className="text-2xl font-semibold text-slate-900">{meeting.booked}</strong> of {meeting.total} times booked
        </p>
        <p className="text-sm text-slate-600">
          <strong className="text-2xl font-semibold text-slate-900">{meeting.unbooked.length}</strong>{" "}
          {meeting.unbooked.length === 1 ? "child" : "children"} still to book
        </p>
        {meeting.canManage && (
          <div className="ml-auto flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pending || withParents === 0 || meeting.freeAhead === 0}
              onClick={() => run(() => remindUnbooked(meeting.id), (r) => `Reminder sent to the families of ${r.sent} ${r.sent === 1 ? "child" : "children"}.`)}
              className="btn bg-white px-3 text-brand-700 ring-1 ring-slate-200 hover:bg-brand-50 disabled:opacity-50"
            >
              <Bell className="h-4 w-4" /> Remind families
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                if (confirm(`Cancel "${meeting.title}"? Families with a booking are told it's off.`)) run(() => deleteMeeting(meeting.id));
              }}
              className="btn bg-white px-3 text-rose-600 ring-1 ring-slate-200 hover:bg-rose-50"
            >
              <Trash2 className="h-4 w-4" /> Cancel meeting
            </button>
          </div>
        )}
        {(error || done) && (
          <p role={error ? "alert" : "status"} className={`w-full text-sm ${error ? "text-rose-600" : "text-emerald-600"}`}>{error ?? done}</p>
        )}
      </div>

      {byDay(meeting.slots, (s) => s.startsAt, timeZone).map(({ day, items }) => (
        <section key={day} aria-label={day}>
          <h3 className="mb-2 text-sm font-semibold text-slate-700">{day}</h3>
          <ul className="card divide-y divide-slate-100">
            {items.map((s) => {
              const past = Date.parse(s.startsAt) <= now;
              return (
                <li key={s.id} className={`flex items-center gap-3 px-4 py-2.5 ${past ? "opacity-60" : ""}`}>
                  <span className="w-20 shrink-0 text-sm font-medium text-slate-900 tabular-nums">{timeOf(s.startsAt, timeZone)}</span>
                  {s.student ? (
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-900">{s.student.name}</p>
                      <p className="truncate text-xs text-slate-500">{s.student.parents.join(", ") || "No parent account"}</p>
                    </div>
                  ) : (
                    <span className="flex-1 text-sm text-slate-400">Free</span>
                  )}
                  {s.student && meeting.canManage && !past && (
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => {
                        if (confirm(`Cancel ${s.student!.name}'s booking? Their family will be asked to pick another time.`)) run(() => removeBooking(s.id));
                      }}
                      className="rounded-lg px-2 py-1 text-xs font-medium text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      aria-label={`Cancel ${s.student.name}'s booking`}
                    >
                      Cancel
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      {meeting.unbooked.length > 0 && (
        <section aria-label="Still to book">
          <h3 className="mb-2 text-sm font-semibold text-slate-700">Still to book</h3>
          <ul className="card divide-y divide-slate-100">
            {meeting.unbooked.map((u) => (
              <li key={u.studentId} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <span className="text-sm font-medium text-slate-900">{u.name}</span>
                <span className={`truncate text-xs ${u.parents.length ? "text-slate-500" : "font-medium text-amber-700"}`}>
                  {u.parents.length ? u.parents.join(", ") : "No parent account: arrange a time directly"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
