"use client";

import { useActionState, useState } from "react";
import { CalendarPlus, Loader2, MapPin, Plus, Trash2 } from "lucide-react";
import { createMeeting } from "@/lib/meeting-actions";
import type { FormState } from "@/lib/actions";
import type { ClassRow } from "@/lib/queries";
import { MAX_SLOTS, SLOT_LENGTHS } from "@/lib/meeting-meta";
import { isDay, isTime } from "@/lib/absence-meta";
import { keepValues } from "@/lib/keep-values";

type Block = { key: number; day: string; from: string; to: string };

const minutesOf = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** Teachers and admins: offer meeting slots to one class's parents. */
export function MeetingForm({ classes, today, timeZone }: { classes: ClassRow[]; today: string; timeZone: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(createMeeting, {});
  const [minutes, setMinutes] = useState(10);
  const [blocks, setBlocks] = useState<Block[]>([{ key: 1, day: "", from: "16:00", to: "18:00" }]);
  const update = (key: number, patch: Partial<Block>) => setBlocks((bs) => bs.map((b) => (b.key === key ? { ...b, ...patch } : b)));

  // Live count of the slots these blocks make.
  const count = blocks.reduce((n, b) => {
    if (!isDay(b.day) || !isTime(b.from) || !isTime(b.to)) return n;
    return n + Math.max(0, Math.floor((minutesOf(b.to) - minutesOf(b.from)) / minutes));
  }, 0);

  return (
    <form onSubmit={keepValues(action)} className="card space-y-6 p-5 sm:p-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="m-class" className="label">Class</label>
          <select id="m-class" name="classId" required defaultValue={classes.length === 1 ? classes[0].id : ""} className="input">
            {classes.length > 1 && <option value="" disabled>Choose a class</option>}
            {classes.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="m-title" className="label">Title</label>
          <input id="m-title" name="title" maxLength={120} className="input" defaultValue="Parent–teacher meetings" />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="m-location" className="label">
            Where <span className="font-normal text-slate-400">(optional)</span>
          </label>
          <div className="relative">
            <MapPin className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input id="m-location" name="location" maxLength={200} className="input pl-9" placeholder="e.g. Room 204, or a video call link" />
          </div>
        </div>
      </div>

      <fieldset>
        <legend className="label">Each meeting lasts</legend>
        <div className="flex flex-wrap gap-2">
          {SLOT_LENGTHS.filter((m) => m >= 5 && m <= 30).map((m) => (
            <label
              key={m}
              className={`cursor-pointer rounded-full px-3.5 py-2 text-sm font-medium ring-1 transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500 ${
                minutes === m ? "bg-brand-600 text-white ring-brand-600" : "bg-white text-slate-700 ring-slate-200 hover:ring-slate-300"
              }`}
            >
              <input type="radio" name="slotMinutes" value={m} checked={minutes === m} onChange={() => setMinutes(m)} className="sr-only" />
              {m} min
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="label">When you&apos;re free</legend>
        <p className="-mt-1 mb-3 text-xs text-slate-500">
          Add a block for each day or session. It&apos;s cut into back-to-back {minutes}-minute slots. Times are in the
          school&apos;s time zone ({timeZone.replace(/_/g, " ")}).
        </p>
        <ul className="space-y-2.5">
          {blocks.map((b, i) => (
            <li key={b.key} className="grid grid-cols-[1fr_auto] items-end gap-2 rounded-xl bg-slate-50 p-3 sm:grid-cols-[1.4fr_1fr_1fr_auto]">
              <div className="col-span-2 sm:col-span-1">
                <label htmlFor={`m-day-${b.key}`} className="label">Day</label>
                <input
                  id={`m-day-${b.key}`} name="day" type="date" required min={today} value={b.day}
                  onChange={(e) => update(b.key, { day: e.target.value })} className="input bg-white"
                />
              </div>
              <div className="col-span-2 grid grid-cols-2 gap-2 sm:col-span-2">
                <div>
                  <label htmlFor={`m-from-${b.key}`} className="label">From</label>
                  <input
                    id={`m-from-${b.key}`} name="from" type="time" required value={b.from}
                    onChange={(e) => update(b.key, { from: e.target.value })} className="input bg-white"
                  />
                </div>
                <div>
                  <label htmlFor={`m-to-${b.key}`} className="label">To</label>
                  <input
                    id={`m-to-${b.key}`} name="to" type="time" required value={b.to}
                    onChange={(e) => update(b.key, { to: e.target.value })} className="input bg-white"
                  />
                </div>
              </div>
              {blocks.length > 1 && (
                <button
                  type="button"
                  onClick={() => setBlocks((bs) => bs.filter((x) => x.key !== b.key))}
                  aria-label={`Remove block ${i + 1}`}
                  className="col-start-2 row-start-1 self-start rounded-lg p-2 text-slate-400 hover:bg-white hover:text-rose-600 sm:col-start-auto sm:row-start-auto sm:self-end"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={() =>
            setBlocks((bs) => [...bs, { key: Math.max(...bs.map((x) => x.key)) + 1, day: "", from: bs.at(-1)?.from ?? "16:00", to: bs.at(-1)?.to ?? "18:00" }])
          }
          className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:text-brand-700"
        >
          <Plus className="h-4 w-4" /> Add another day or session
        </button>
      </fieldset>

      <div>
        <label htmlFor="m-note" className="label">
          Note for parents <span className="font-normal text-slate-400">(optional)</span>
        </label>
        <textarea
          id="m-note" name="note" rows={2} maxLength={1000} className="input resize-none"
          placeholder="e.g. We'll go over this term's progress. Please be on time; the next family is right after you."
        />
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-5">
        <button type="submit" disabled={pending || count === 0 || count > MAX_SLOTS} className="btn-primary px-5">
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarPlus className="h-4 w-4" />}
          Open for booking
        </button>
        <p className={`text-sm ${count > MAX_SLOTS ? "text-rose-600" : "text-slate-500"}`} aria-live="polite">
          {count === 0
            ? "Pick a day to see how many slots that makes."
            : count > MAX_SLOTS
              ? `${count} slots: offer up to ${MAX_SLOTS} at a time.`
              : `${count} slot${count === 1 ? "" : "s"}. Parents are told straight away.`}
        </p>
        {state.error && <p role="alert" className="w-full text-sm text-rose-600">{state.error}</p>}
      </div>
    </form>
  );
}
