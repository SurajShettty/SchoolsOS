"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { Check, CheckCircle2, Clock, Loader2, Send, Undo2 } from "lucide-react";
import { cancelAbsence, markAbsenceSeen, reportAbsence } from "@/lib/absence-actions";
import type { FormState } from "@/lib/actions";
import type { AbsenceView } from "@/lib/absences";
import type { ChildView } from "@/lib/queries";
import {
  ABSENCE_KINDS, ABSENCE_REASONS, AHEAD_DAYS, BACK_DAYS, MAX_SPAN_DAYS, addDays, describeAbsence, kindMeta, reasonLabel,
  type AbsenceKind,
} from "@/lib/absence-meta";
import { keepValues } from "@/lib/keep-values";
import { Avatar } from "./avatar";

const KIND_STYLE: Record<AbsenceKind, string> = {
  absent: "bg-rose-50 text-rose-700 ring-rose-200",
  late: "bg-amber-50 text-amber-800 ring-amber-200",
  early: "bg-sky-50 text-sky-700 ring-sky-200",
};

/** A pill-shaped radio button. */
function Chip({ name, value, checked, onChange, children }: {
  name: string; value: string; checked: boolean; onChange: () => void; children: React.ReactNode;
}) {
  return (
    <label
      className={`cursor-pointer rounded-full px-3.5 py-2 text-sm font-medium ring-1 transition select-none has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500 ${
        checked ? "bg-brand-600 text-white ring-brand-600" : "bg-white text-slate-700 ring-slate-200 hover:ring-slate-300"
      }`}
    >
      <input type="radio" name={name} value={value} checked={checked} onChange={onChange} className="sr-only" required />
      {children}
    </label>
  );
}

/** Parents: tell the class teacher a child is away, late or leaving early. */
export function ReportAbsenceForm({ kids, today }: { kids: ChildView[]; today: string }) {
  const [studentId, setStudentId] = useState(kids.length === 1 ? kids[0].id : 0);
  const [kind, setKind] = useState<AbsenceKind>("absent");
  const [date, setDate] = useState(today);
  const [multi, setMulti] = useState(false);
  const [reason, setReason] = useState("");
  const [sentFor, setSentFor] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const [state, action, pending] = useActionState<FormState, FormData>(async (prev, fd) => {
    const res = await reportAbsence(prev, fd);
    if (res.ok) {
      setSentFor(kids.find((k) => k.id === Number(fd.get("studentId")))?.name ?? null);
      formRef.current?.reset();
      setKind("absent");
      setDate(today);
      setMulti(false);
      setReason("");
      if (kids.length > 1) setStudentId(0);
    } else {
      setSentFor(null);
    }
    return res;
  }, {});

  const tomorrow = addDays(today, 1);
  return (
    <form ref={formRef} onSubmit={keepValues(action)} className="card space-y-5 p-5" aria-labelledby="report-heading">
      <div>
        <h2 id="report-heading" className="font-semibold text-slate-900">Report an absence</h2>
        <p className="mt-0.5 text-sm text-slate-500">Your child&apos;s class teacher is told straight away.</p>
      </div>

      {kids.length === 1 ? (
        <input type="hidden" name="studentId" value={kids[0].id} />
      ) : (
        <fieldset>
          <legend className="label">Who</legend>
          <div className="flex flex-wrap gap-2">
            {kids.map((k) => (
              <Chip key={k.id} name="studentId" value={String(k.id)} checked={studentId === k.id} onChange={() => setStudentId(k.id)}>
                {k.name.split(" ")[0]}
                {k.className && <span className="font-normal opacity-75"> · {k.className}</span>}
              </Chip>
            ))}
          </div>
        </fieldset>
      )}

      <fieldset>
        <legend className="label">What&apos;s happening</legend>
        <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1">
          {ABSENCE_KINDS.map((k) => (
            <label
              key={k.key}
              className={`cursor-pointer rounded-lg px-2 py-2 text-center text-sm font-medium transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500 ${
                kind === k.key ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
              }`}
            >
              <input type="radio" name="kind" value={k.key} checked={kind === k.key} onChange={() => setKind(k.key)} className="sr-only" />
              {k.label}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="absence-date" className="label">{kind === "absent" && multi ? "First day" : "Day"}</label>
          <input
            id="absence-date"
            name="date"
            type="date"
            required
            value={date}
            min={addDays(today, -BACK_DAYS)}
            max={addDays(today, AHEAD_DAYS)}
            onChange={(e) => setDate(e.target.value)}
            className="input"
          />
          <div className="mt-2 flex gap-1.5">
            {[["Today", today], ["Tomorrow", tomorrow]].map(([label, value]) => (
              <button
                key={label}
                type="button"
                onClick={() => setDate(value)}
                aria-pressed={date === value}
                className={`rounded-full px-2.5 py-1 text-xs font-medium ring-1 transition ${
                  date === value ? "bg-brand-50 text-brand-700 ring-brand-200" : "text-slate-500 ring-slate-200 hover:bg-slate-50"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {kind === "absent" ? (
          multi ? (
            <div>
              <label htmlFor="absence-until" className="label">Last day</label>
              <input
                id="absence-until"
                name="until"
                type="date"
                required
                min={date}
                max={addDays(date, MAX_SPAN_DAYS - 1)}
                className="input"
              />
              <button type="button" onClick={() => setMulti(false)} className="mt-2 text-xs font-medium text-slate-500 hover:text-slate-700">
                Just one day
              </button>
            </div>
          ) : (
            <div className="sm:pt-7">
              <button type="button" onClick={() => setMulti(true)} className="text-sm font-medium text-brand-600 hover:text-brand-700">
                + More than one day
              </button>
            </div>
          )
        ) : (
          <div>
            <label htmlFor="absence-time" className="label">{kind === "late" ? "Arriving around" : "Picking up at"}</label>
            <div className="relative">
              <Clock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input id="absence-time" name="time" type="time" required className="input pl-9" />
            </div>
          </div>
        )}
      </div>

      <fieldset>
        <legend className="label">Reason</legend>
        <div className="flex flex-wrap gap-2">
          {ABSENCE_REASONS.map((r) => (
            <Chip key={r.key} name="reason" value={r.key} checked={reason === r.key} onChange={() => setReason(r.key)}>
              {r.label}
            </Chip>
          ))}
        </div>
      </fieldset>

      <div>
        <label htmlFor="absence-note" className="label">
          Note for the teacher <span className="font-normal text-slate-400">(optional)</span>
        </label>
        <textarea
          id="absence-note"
          name="note"
          rows={2}
          maxLength={500}
          className="input resize-none"
          placeholder="e.g. Fever since last night. Back on Monday."
        />
        <p className="mt-1 text-xs text-slate-500">Only your child&apos;s teachers and the school&apos;s admins can read it.</p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className="btn-primary px-5">
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          Send to the teacher
        </button>
        {state.error && <p role="alert" className="text-sm text-rose-600">{state.error}</p>}
        {state.ok && sentFor && !pending && (
          <p role="status" className="flex items-center gap-1.5 text-sm text-emerald-600">
            <CheckCircle2 className="h-4 w-4" /> Sent. {sentFor.split(" ")[0]}&apos;s teacher has been told.
          </p>
        )}
      </div>
    </form>
  );
}

/** One report. Parents can cancel it until it's over; staff can mark it seen. */
export function AbsenceCard({
  absence: a,
  today,
  timeZone,
  viewer,
}: {
  absence: AbsenceView;
  today: string;
  timeZone: string;
  viewer: "parent" | "staff";
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<FormState>) =>
    start(async () => {
      setError(null);
      const res = await fn();
      if (res.error) setError(res.error);
    });

  const reportedAt = new Date(a.reportedAt).toLocaleString("en-US", {
    timeZone, month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  });
  const over = a.endDate < today;

  return (
    <li className="card p-4">
      <div className="flex items-start gap-3">
        <Avatar name={a.studentName} size="md" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="font-semibold text-slate-900">{a.studentName}</p>
            {a.className && <span className="text-xs text-slate-500">{a.className}</span>}
            <span className={`ml-auto rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${KIND_STYLE[a.kind]}`}>
              {kindMeta(a.kind).short}
            </span>
          </div>
          <p className="mt-0.5 text-sm text-slate-700">
            {describeAbsence(a, today)} · {reasonLabel(a.reason)}
          </p>
          {a.note && (
            <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-sm whitespace-pre-wrap text-slate-700">{a.note}</p>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-slate-500">
            <span>
              {a.reportedByMe ? "You reported" : `Reported by ${a.reportedBy ?? "a parent"}`} · {reportedAt}
            </span>
            {a.seenBy ? (
              <span className="flex items-center gap-1 font-medium text-emerald-700">
                <Check className="h-3.5 w-3.5" /> Seen by {a.seenBy}
              </span>
            ) : viewer === "parent" ? (
              <span>Not seen yet</span>
            ) : null}

            {viewer === "staff" && !a.seenBy && (
              <button
                type="button"
                disabled={pending}
                onClick={() => run(() => markAbsenceSeen(a.id))}
                className="btn ml-auto bg-white px-3 py-1.5 text-xs text-brand-700 ring-1 ring-slate-200 hover:bg-brand-50 hover:ring-brand-200"
              >
                {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                Mark as seen
              </button>
            )}
            {viewer === "parent" && !over && (
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  if (confirm(`Cancel this report for ${a.studentName}?`)) run(() => cancelAbsence(a.id));
                }}
                className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-700"
              >
                {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Undo2 className="h-3.5 w-3.5" />}
                Cancel report
              </button>
            )}
          </div>
          {error && <p role="alert" className="mt-2 text-xs text-rose-600">{error}</p>}
        </div>
      </div>
    </li>
  );
}
