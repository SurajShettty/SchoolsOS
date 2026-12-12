"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { CalendarPlus, Check, ChevronDown, Copy, Loader2, RotateCcw } from "lucide-react";
import { addHoliday, resetCalendarLink } from "@/lib/calendar-actions";
import type { FormState } from "@/lib/actions";

/**
 * "Add to my calendar": subscribe once and school events, holidays and booked meetings appear in
 * Google / Apple / Outlook, and keep updating by themselves.
 */
export function SubscribeCalendar({ httpsUrl, schoolName, reachable }: {
  httpsUrl: string;
  schoolName: string;
  /** False on localhost: Google fetches feeds from its own servers, which can't reach this computer. */
  reachable: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [resetting, startReset] = useTransition();
  const [resetDone, setResetDone] = useState(false);
  const webcal = httpsUrl.replace(/^https?:/, "webcal:");
  const google = `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcal)}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(httpsUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard blocked: the address is shown in the box to copy by hand.
    }
  };

  return (
    <section aria-labelledby="subscribe-heading" className="card mt-6 overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls="subscribe-panel"
        className="flex w-full items-center gap-3 p-4 text-left sm:p-5"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
          <CalendarPlus className="h-5 w-5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span id="subscribe-heading" className="block font-semibold text-slate-900">Add to my calendar</span>
          <span className="block text-sm text-slate-500">Events, holidays and your meetings in Google or Apple Calendar, kept up to date.</span>
        </span>
        <ChevronDown className={`h-5 w-5 shrink-0 text-slate-400 transition ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>

      {open && (
        <div id="subscribe-panel" className="space-y-4 border-t border-slate-100 p-4 sm:p-5">
          <div className="grid gap-2 sm:grid-cols-2">
            <a
              href={google}
              target="_blank"
              rel="noopener noreferrer"
              className="btn justify-center bg-white text-slate-800 ring-1 ring-slate-200 hover:bg-slate-50"
            >
              <GoogleMark /> Google Calendar
            </a>
            <a href={webcal} className="btn justify-center bg-white text-slate-800 ring-1 ring-slate-200 hover:bg-slate-50">
              <AppleMark /> Apple Calendar
            </a>
          </div>
          {!reachable && (
            <p className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
              Google Calendar can only subscribe once SchoolsOS is online at a public address. It can&apos;t reach this computer.
            </p>
          )}

          <div>
            <label htmlFor="calendar-url" className="label">Outlook or another calendar app: subscribe to this address</label>
            <div className="flex gap-2">
              <input id="calendar-url" readOnly value={httpsUrl} onFocus={(e) => e.currentTarget.select()} className="input min-w-0 flex-1 font-mono text-xs" />
              <button type="button" onClick={copy} className="btn-ghost shrink-0 ring-1 ring-slate-200" aria-label="Copy calendar address">
                {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
          </div>

          <ul className="list-disc space-y-1 pl-5 text-xs text-slate-500">
            <li>New and changed events appear by themselves. Apple Calendar checks every few hours; Google can take up to a day.</li>
            <li>This address is private to you: it shows {schoolName}&apos;s events for your classes or children. Don&apos;t share it.</li>
          </ul>

          <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              disabled={resetting}
              onClick={() => {
                if (!confirm("Make a new calendar address? Calendars subscribed with the current one stop updating, and you'll need to add it again.")) return;
                startReset(async () => {
                  await resetCalendarLink();
                  setResetDone(true);
                });
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800"
            >
              {resetting ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <RotateCcw className="h-3.5 w-3.5" aria-hidden />}
              Shared it by mistake? Make a new address
            </button>
            {resetDone && <span role="status" className="text-xs text-emerald-700">New address ready. Add it to your calendar again.</span>}
          </div>
        </div>
      )}
    </section>
  );
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden>
      <rect x="3" y="3" width="18" height="18" rx="3" fill="#fff" stroke="#4285F4" strokeWidth="2" />
      <path d="M3 8h18" stroke="#4285F4" strokeWidth="2" />
      <text x="12" y="18.5" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#4285F4" fontFamily="Arial, sans-serif">31</text>
    </svg>
  );
}

function AppleMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden>
      <rect x="3" y="3" width="18" height="18" rx="4" fill="#fff" stroke="#ef4444" strokeWidth="2" />
      <path d="M3 9h18" stroke="#ef4444" strokeWidth="2" />
      <circle cx="12" cy="15" r="2" fill="#334155" />
    </svg>
  );
}

/** Admin: add a holiday. "Last day" is optional for one-day holidays. */
export function HolidayForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(addHoliday, {});
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) form.current?.reset();
  }, [state.ok, state.at]);
  return (
    <form ref={form} action={action} className="card mt-3 space-y-3 p-4">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_10rem_10rem]">
        <div>
          <label htmlFor="holiday-name" className="label">Holiday</label>
          <input id="holiday-name" name="name" required maxLength={80} placeholder="e.g. Diwali break" className="input" />
        </div>
        <div>
          <label htmlFor="holiday-from" className="label">First day</label>
          <input id="holiday-from" name="from" type="date" required className="input" />
        </div>
        <div>
          <label htmlFor="holiday-to" className="label">Last day <span className="font-normal text-slate-400">(optional)</span></label>
          <input id="holiday-to" name="to" type="date" className="input" />
        </div>
      </div>
      {state.error && <p role="alert" className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">{state.error}</p>}
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className="btn-primary">
          {pending && <Loader2 className="h-4 w-4 animate-spin" />}
          Add holiday
        </button>
        {state.ok && !pending && <span role="status" className="text-sm text-emerald-700">Added. It&apos;s in everyone&apos;s subscribed calendars at their next refresh.</span>}
      </div>
    </form>
  );
}
