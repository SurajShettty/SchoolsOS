"use client";

import { useActionState, useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Coffee, Loader2, MapPin, Pencil, Plus, Trash2, X } from "lucide-react";
import { addPeriods, deletePeriod, updatePeriod } from "@/lib/timetable-actions";
import type { FormState } from "@/lib/actions";
import { dayName, dayShort, isBreak, minutesOf, periodTime, shownDays, WEEK, type Period } from "@/lib/timetable-meta";

type Staff = { id: number; name: string };
/** Admins editing a class's timetable. */
type Editing = { classId: number; className: string; staff: Staff[] };

/**
 * A week's timetable. `show` says what the second line of each period names: the teacher (a class's
 * timetable) or the class (a teacher's). `today`/`nowMins` are the school's weekday and time when the
 * page was made; `closed` names today's holiday, if any.
 */
export function Timetable({
  periods, show, today, nowMins, closed, edit, toolbar,
}: {
  periods: Period[]; show: "teacher" | "class"; today: number; nowMins: number; closed: string | null; edit?: Editing;
  /** Shown at the left of the row above the week (the picker). */
  toolbar?: React.ReactNode;
}) {
  const days = shownDays(periods);
  const [phoneDay, setPhoneDay] = useState(days.includes(today) ? today : days[0]);
  const [dialog, setDialog] = useState<{ period?: Period; day?: number } | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const open = (d: { period?: Period; day?: number }) => {
    opener.current = document.activeElement as HTMLElement | null;
    setDialog(d);
  };
  const close = useCallback(() => {
    setDialog(null);
    // The button that opened it may be gone (period deleted): fall back to the page heading.
    requestAnimationFrame(() => (opener.current?.isConnected ? opener.current : document.querySelector<HTMLElement>("h1"))?.focus());
  }, []);

  const byDay = (d: number) => periods.filter((p) => p.day === d);
  // The period on now, and the next one today (school time). Not on a holiday.
  const todays = closed ? [] : byDay(today);
  const nowId = todays.find((p) => minutesOf(p.start) <= nowMins && nowMins < minutesOf(p.end))?.id;
  const nextId = todays.find((p) => minutesOf(p.start) > nowMins)?.id;
  const tag = (p: Period) => (p.id === nowId ? "now" : p.id === nextId ? "next" : null);

  const card = (p: Period, size: "sm" | "lg") => (
    <PeriodCard key={p.id} p={p} show={show} size={size} tag={tag(p)} onEdit={edit ? () => open({ period: p }) : undefined} />
  );
  const addButton = (d: number, label: string) =>
    edit && (
      <button
        type="button"
        onClick={() => open({ day: d })}
        className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 px-3 py-2.5 text-sm font-medium text-slate-500 transition hover:border-brand-500 hover:text-brand-700"
      >
        <Plus className="h-4 w-4" aria-hidden /> {label}
      </button>
    );

  return (
    <>
      {(toolbar || edit) && (
        <div className="mt-6 flex flex-wrap items-end justify-between gap-3">
          {toolbar}
          {edit && (
            <button type="button" onClick={() => open({ day: days.includes(today) ? today : 1 })} className="btn-primary">
              <Plus className="h-4 w-4" aria-hidden /> Add period
            </button>
          )}
        </div>
      )}

      {/* Phones: one day at a time. */}
      <div className="mt-5 md:hidden">
        <div role="tablist" aria-label="Day" className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
          {days.map((d) => {
            const on = d === phoneDay;
            return (
              <button
                key={d}
                type="button"
                role="tab"
                id={`tt-tab-${d}`}
                aria-selected={on}
                aria-controls="tt-day-panel"
                onClick={() => setPhoneDay(d)}
                className={`flex flex-col items-center rounded-xl py-2 text-sm font-medium ${
                  on ? "bg-brand-600 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"
                }`}
              >
                {dayShort(d)}
                <span className={`mt-1 h-1.5 w-1.5 rounded-full ${d === today ? (on ? "bg-white" : "bg-brand-600") : "bg-transparent"}`} aria-hidden />
                {d === today && <span className="sr-only"> (today)</span>}
              </button>
            );
          })}
        </div>
        <div id="tt-day-panel" role="tabpanel" aria-labelledby={`tt-tab-${phoneDay}`} className="mt-4 space-y-2">
          {phoneDay === today && closed && <ClosedNote name={closed} />}
          {byDay(phoneDay).map((p) => card(p, "lg"))}
          {byDay(phoneDay).length === 0 && !edit && <p className="py-6 text-center text-sm text-slate-500">Nothing on {dayName(phoneDay)}.</p>}
          {addButton(phoneDay, `Add to ${dayName(phoneDay)}`)}
        </div>
      </div>

      {/* Wider screens: the whole week. */}
      <div className="mt-5 hidden gap-3 md:grid" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
        {days.map((d) => (
          <section key={d} aria-label={dayName(d)} className="min-w-0">
            <h2 className={`mb-2 flex items-center gap-2 px-1 text-sm font-semibold ${d === today ? "text-brand-700" : "text-slate-700"}`}>
              {dayName(d)}
              {d === today && <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700">Today</span>}
            </h2>
            <div className="space-y-2">
              {d === today && closed && <ClosedNote name={closed} />}
              {byDay(d).map((p) => card(p, "sm"))}
              {byDay(d).length === 0 && !edit && <p className="px-1 py-3 text-sm text-slate-400">Nothing on</p>}
              {addButton(d, "Add")}
            </div>
          </section>
        ))}
      </div>

      {edit && dialog && <PeriodDialog edit={edit} period={dialog.period} day={dialog.day ?? 1} periods={periods} onClose={close} />}
    </>
  );
}

function ClosedNote({ name }: { name: string }) {
  return <p className="rounded-xl bg-amber-50 px-3 py-2.5 text-sm font-medium text-amber-800">No school today: {name}</p>;
}

function PeriodCard({
  p, show, size, tag, onEdit,
}: { p: Period; show: "teacher" | "class"; size: "sm" | "lg"; tag: "now" | "next" | null; onEdit?: () => void }) {
  const quiet = isBreak(p.subject);
  const second = show === "teacher" ? p.teacherName : p.className;
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <p className={`text-xs text-slate-500 ${size === "lg" ? "text-sm" : ""}`} style={{ fontVariantNumeric: "tabular-nums" }}>{periodTime(p)}</p>
        {tag && (
          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${tag === "now" ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-600"}`}>
            {tag === "now" ? "Now" : "Next"}
          </span>
        )}
      </div>
      <p className={`mt-0.5 flex items-center gap-1.5 font-semibold ${quiet ? "text-slate-600" : "text-slate-900"} ${size === "lg" ? "text-base" : "text-sm"}`}>
        {quiet && <Coffee className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />}
        <span className="min-w-0 break-words">{p.subject}</span>
      </p>
      {(second || p.room) && (
        <p className="mt-0.5 flex flex-wrap gap-x-2.5 text-xs text-slate-500">
          {second && <span className="min-w-0 break-words">{second}</span>}
          {p.room && (
            <span className="inline-flex items-center gap-0.5">
              <MapPin className="h-3 w-3 shrink-0" aria-hidden />
              <span className="sr-only">Room: </span>
              {p.room}
            </span>
          )}
        </p>
      )}
    </>
  );
  const look = `block w-full rounded-xl px-3 py-2.5 text-left ${
    tag === "now" ? "ring-2 ring-brand-500" : quiet ? "ring-1 ring-slate-200 ring-inset" : "ring-1 ring-slate-200"
  } ${quiet ? "bg-slate-50" : "bg-white"}`;
  if (!onEdit) return <div className={look}>{body}</div>;
  return (
    <button
      type="button"
      onClick={onEdit}
      aria-label={`Edit ${p.subject}, ${dayName(p.day)} ${periodTime(p)}`}
      className={`${look} group relative transition hover:ring-brand-500`}
    >
      {body}
      <Pencil className="absolute right-2.5 bottom-2.5 h-3.5 w-3.5 text-slate-300 opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100" aria-hidden />
    </button>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");
const hhmm = (mins: number) => `${pad(Math.floor(Math.min(mins, 23 * 60 + 59) / 60))}:${pad(Math.min(mins, 23 * 60 + 59) % 60)}`;

/** Add a period (on one or more days) or change one. */
function PeriodDialog({
  edit, period, day, periods, onClose,
}: { edit: Editing; period?: Period; day: number; periods: Period[]; onClose: () => void }) {
  const adding = !period;
  const action = adding ? addPeriods.bind(null, edit.classId) : updatePeriod.bind(null, period.id);
  const [state, formAction, saving] = useActionState<FormState, FormData>(action, {});
  const [deleting, startDelete] = useTransition();
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const busy = saving || deleting;
  const panel = useRef<HTMLDivElement>(null);

  // New period: start where the day's last one ends, and last as long.
  const defaults = (() => {
    if (period) return { start: period.start, end: period.end };
    const last = periods.filter((p) => p.day === day).at(-1);
    if (!last) return { start: "09:00", end: "09:45" };
    const s = minutesOf(last.end);
    const len = Math.max(15, minutesOf(last.end) - minutesOf(last.start));
    return { start: hhmm(s), end: hhmm(s + len) };
  })();
  const subjects = [...new Set(["Break", "Lunch", ...periods.map((p) => p.subject)])].sort();
  const rooms = [...new Set(periods.map((p) => p.room).filter(Boolean) as string[])].sort();

  useEffect(() => {
    if (state.ok) onClose();
  }, [state.ok, state.at, onClose]);

  useEffect(() => {
    panel.current?.querySelector<HTMLElement>("input[name=subject]")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, busy]);

  const remove = () => {
    if (!period || !confirm(`Remove ${period.subject} on ${dayName(period.day)} (${periodTime(period)})?`)) return;
    startDelete(async () => {
      const r = await deletePeriod(period.id);
      if (r.error) setDeleteError(r.error);
      else onClose();
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/30 backdrop-blur-[2px] sm:items-center sm:p-4" onClick={() => !busy && onClose()}>
      <div
        ref={panel}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="period-title"
        className="flex max-h-[92vh] w-full flex-col rounded-t-2xl bg-white text-left shadow-xl sm:max-w-lg sm:rounded-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 id="period-title" className="font-semibold text-slate-900">
            {adding ? `Add a period to ${edit.className}` : `Edit ${period.subject}`}
          </h2>
          <button type="button" onClick={onClose} disabled={busy} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>

        <form action={formAction} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
            <div>
              <label htmlFor="period-subject" className="label">Subject</label>
              <input
                id="period-subject" name="subject" required maxLength={60} list="period-subjects" autoComplete="off"
                defaultValue={period?.subject} placeholder="e.g. Maths, Break, Lunch" className="input"
              />
              <datalist id="period-subjects">{subjects.map((s) => <option key={s} value={s} />)}</datalist>
            </div>

            {adding ? (
              <fieldset>
                <legend className="label">Days</legend>
                <div className="flex flex-wrap gap-1.5">
                  {WEEK.map((d) => (
                    <label key={d} className="cursor-pointer">
                      <input type="checkbox" name="day" value={d} defaultChecked={d === day} className="peer sr-only" />
                      <span className="inline-flex min-w-12 justify-center rounded-lg px-2.5 py-1.5 text-sm font-medium text-slate-600 ring-1 ring-slate-200 transition peer-checked:bg-brand-600 peer-checked:text-white peer-checked:ring-brand-600 peer-focus-visible:ring-2 peer-focus-visible:ring-brand-500">
                        {dayShort(d)}
                      </span>
                    </label>
                  ))}
                </div>
                <p className="mt-1.5 text-xs text-slate-500">Pick several days to add the same period to each.</p>
              </fieldset>
            ) : (
              <div>
                <label htmlFor="period-day" className="label">Day</label>
                <select id="period-day" name="day" defaultValue={period.day} className="input">
                  {WEEK.map((d) => <option key={d} value={d}>{dayName(d)}</option>)}
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="period-start" className="label">Starts</label>
                <input id="period-start" name="start" type="time" required defaultValue={defaults.start} className="input" />
              </div>
              <div>
                <label htmlFor="period-end" className="label">Ends</label>
                <input id="period-end" name="end" type="time" required defaultValue={defaults.end} className="input" />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="period-teacher" className="label">Teacher <span className="font-normal text-slate-400">(optional)</span></label>
                <select id="period-teacher" name="teacher" defaultValue={period?.teacherId ?? ""} className="input">
                  <option value="">No teacher</option>
                  {edit.staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="period-room" className="label">Room <span className="font-normal text-slate-400">(optional)</span></label>
                <input id="period-room" name="room" maxLength={40} list="period-rooms" autoComplete="off" defaultValue={period?.room ?? ""} placeholder="e.g. Science lab" className="input" />
                <datalist id="period-rooms">{rooms.map((r) => <option key={r} value={r} />)}</datalist>
              </div>
            </div>

            {(state.error || deleteError) && (
              <p role="alert" className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">{state.error ?? deleteError}</p>
            )}
          </div>

          <div className="flex items-center gap-2 border-t border-slate-100 px-5 py-4">
            {!adding && (
              <button type="button" onClick={remove} disabled={busy} className="btn-ghost mr-auto text-rose-600 hover:bg-rose-50">
                {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" aria-hidden />}
                Remove
              </button>
            )}
            <button type="button" onClick={onClose} disabled={busy} className={`btn-ghost ${adding ? "ml-auto" : ""}`}>Cancel</button>
            <button type="submit" disabled={busy} className="btn-primary">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {adding ? "Add period" : "Save"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/** Staff: choose a class's timetable or a teacher's. */
export function TimetablePicker({
  classes, teachers, value,
}: { classes: { id: number; name: string }[]; teachers: { id: number; name: string }[]; value: string }) {
  const router = useRouter();
  return (
    <div className="w-full max-w-xs">
      <label htmlFor="tt-pick" className="label">Showing</label>
      <select id="tt-pick" value={value} onChange={(e) => router.push(`/timetable?${e.target.value}`)} className="input">
        {classes.length > 0 && (
          <optgroup label="Classes">
            {classes.map((c) => <option key={c.id} value={`class=${c.id}`}>{c.name}</option>)}
          </optgroup>
        )}
        {teachers.length > 0 && (
          <optgroup label="Teachers">
            {teachers.map((t) => <option key={t.id} value={`teacher=${t.id}`}>{t.name}</option>)}
          </optgroup>
        )}
      </select>
    </div>
  );
}
