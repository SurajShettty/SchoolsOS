"use client";

import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { CalendarPlus, Check, ChevronDown, Loader2, Users, X } from "lucide-react";
import { getRsvpDetails, setRsvp } from "@/lib/actions";
import { googleCalendarUrl, type CalendarEvent } from "@/lib/calendar";
import type { RsvpDetails, RsvpStatus, RsvpSummary } from "@/lib/queries";
import { Avatar } from "./avatar";
import { RoleBadge } from "./badges";

/** RSVP buttons, response counts and "Add to calendar" for one event. */
export function EventActions({
  postId,
  rsvp,
  calendar,
  canRespond,
  canSeeResponses,
}: {
  postId: number;
  rsvp: RsvpSummary;
  calendar: CalendarEvent;
  /** Everyone except the organiser. */
  canRespond: boolean;
  /** Organiser and admins. */
  canSeeResponses: boolean;
}) {
  const isPast = rsvp.closed;
  const [, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [showResponses, setShowResponses] = useState(false);
  const [state, setOptimistic] = useOptimistic(rsvp, (s, next: RsvpStatus | null) => {
    const counts = { going: s.going, notGoing: s.notGoing };
    if (s.mine === "going") counts.going--;
    if (s.mine === "not_going") counts.notGoing--;
    if (next === "going") counts.going++;
    if (next === "not_going") counts.notGoing++;
    return { ...s, ...counts, mine: next };
  });

  const answer = (choice: RsvpStatus) => {
    const next = state.mine === choice ? null : choice; // tap again to clear
    setError(null);
    start(async () => {
      setOptimistic(next);
      const res = await setRsvp(postId, next);
      if (res.error) setError(res.error);
    });
  };

  const summary = [
    state.going > 0 && `${state.going} going`,
    state.notGoing > 0 && `${state.notGoing} not going`,
  ].filter(Boolean).join(" · ") || (isPast ? "No responses" : "No responses yet");

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-emerald-100 pt-3">
      {canRespond && !isPast && (
        <div className="flex gap-1.5" role="group" aria-label="Will you attend?">
          <RsvpButton active={state.mine === "going"} onClick={() => answer("going")} tone="going">
            <Check className="h-4 w-4" /> Going
          </RsvpButton>
          <RsvpButton active={state.mine === "not_going"} onClick={() => answer("not_going")} tone="no">
            <X className="h-4 w-4" /> Not going
          </RsvpButton>
        </div>
      )}
      {canRespond && isPast && state.mine && (
        <span className="text-xs font-medium text-slate-500">You said {state.mine === "going" ? "you'd go" : "you couldn't go"}.</span>
      )}

      {canSeeResponses ? (
        <button
          onClick={() => setShowResponses(true)}
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-white"
        >
          <Users className="h-3.5 w-3.5" /> {summary}
        </button>
      ) : (
        <span className="inline-flex items-center gap-1.5 px-1 text-xs text-slate-500">
          <Users className="h-3.5 w-3.5" /> {summary}
        </span>
      )}

      {!isPast && <AddToCalendar postId={postId} calendar={calendar} />}

      {error && <p className="w-full text-xs text-rose-600">{error}</p>}
      {showResponses && <ResponsesPanel postId={postId} onClose={() => setShowResponses(false)} />}
    </div>
  );
}

function RsvpButton({
  active,
  onClick,
  tone,
  children,
}: {
  active: boolean;
  onClick: () => void;
  tone: "going" | "no";
  children: React.ReactNode;
}) {
  const on = tone === "going" ? "bg-emerald-600 text-white ring-emerald-600" : "bg-slate-700 text-white ring-slate-700";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium ring-1 transition ring-inset ${
        active ? on : "bg-white text-slate-700 ring-slate-200 hover:ring-slate-300"
      }`}
    >
      {children}
    </button>
  );
}

function AddToCalendar({ postId, calendar }: { postId: number; calendar: CalendarEvent }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative ml-auto">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-emerald-700 transition hover:bg-white"
      >
        <CalendarPlus className="h-4 w-4" /> Add to calendar <ChevronDown className="h-3.5 w-3.5" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-20 mt-1 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
          <a
            role="menuitem"
            href={googleCalendarUrl(calendar)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2.5 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
          >
            <GoogleMark /> Google Calendar
          </a>
          <a
            role="menuitem"
            href={`/posts/${postId}/event.ics`}
            download
            onClick={() => setOpen(false)}
            className="flex items-center gap-2.5 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
          >
            <AppleMark /> Apple Calendar
          </a>
          <a
            role="menuitem"
            href={`/posts/${postId}/event.ics`}
            download
            onClick={() => setOpen(false)}
            className="flex items-center gap-2.5 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
          >
            <CalendarPlus className="h-4 w-4 text-slate-500" /> Outlook / other (.ics)
          </a>
        </div>
      )}
    </div>
  );
}

function ResponsesPanel({ postId, onClose }: { postId: number; onClose: () => void }) {
  const [data, setData] = useState<RsvpDetails | null | undefined>(undefined);
  const [tab, setTab] = useState<"going" | "notGoing" | "noReply">("going");

  useEffect(() => {
    getRsvpDetails(postId).then(setData);
  }, [postId]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);

  const tabs = data
    ? ([
        ["going", `Going (${data.going.length})`],
        ["notGoing", `Not going (${data.notGoing.length})`],
        ["noReply", `No reply (${data.noReply.length})`],
      ] as const)
    : [];
  const list: { id: number; name: string; role?: "ADMIN" | "TEACHER" | "PARENT" }[] = data ? data[tab] : [];

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/30 backdrop-blur-[2px] sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Event responses"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[80vh] w-full flex-col rounded-t-2xl bg-white shadow-xl sm:max-w-md sm:rounded-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 className="font-semibold text-slate-900">Responses</h2>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>
        {data === undefined ? (
          <div className="flex justify-center p-10"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>
        ) : data === null ? (
          <p className="p-5 text-sm text-slate-500">Only the organiser and admins can see responses.</p>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-1 p-3">
              {tabs.map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setTab(key)}
                  className={`rounded-lg py-2 text-xs font-medium transition ${tab === key ? "bg-slate-100 text-slate-900" : "text-slate-500"}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <ul className="min-h-24 flex-1 overflow-y-auto px-3 pb-4">
              {list.length === 0 ? (
                <li className="px-2 py-6 text-center text-sm text-slate-400">
                  {tab === "noReply" ? "Every parent has replied 🎉" : "No one yet."}
                </li>
              ) : (
                list.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 rounded-lg px-2 py-2">
                    <Avatar name={p.name} size="sm" />
                    <span className="flex-1 text-sm text-slate-800">{p.name}</span>
                    {p.role && <RoleBadge role={p.role} />}
                  </li>
                ))
              )}
            </ul>
            {tab === "noReply" && data.noReply.length > 0 && (
              <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
                Only parents are listed here. Staff can reply too, but aren&apos;t chased.
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden>
      <path fill="#4285F4" d="M21.6 12.23c0-.71-.06-1.4-.18-2.05H12v3.88h5.38a4.6 4.6 0 0 1-2 3.02v2.5h3.24c1.9-1.75 2.98-4.32 2.98-7.35z" />
      <path fill="#34A853" d="M12 22c2.7 0 4.96-.9 6.62-2.42l-3.24-2.5c-.9.6-2.04.95-3.38.95-2.6 0-4.8-1.76-5.59-4.12H3.07v2.58A10 10 0 0 0 12 22z" />
      <path fill="#FBBC05" d="M6.41 13.9a6 6 0 0 1 0-3.8V7.52H3.07a10 10 0 0 0 0 8.96l3.34-2.58z" />
      <path fill="#EA4335" d="M12 5.98c1.47 0 2.79.5 3.83 1.5l2.87-2.87A9.97 9.97 0 0 0 3.07 7.52l3.34 2.58C7.2 7.74 9.4 5.98 12 5.98z" />
    </svg>
  );
}

function AppleMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 text-slate-800" aria-hidden>
      <path
        fill="currentColor"
        d="M16.37 12.6c-.02-2.2 1.8-3.26 1.88-3.31a4.05 4.05 0 0 0-3.18-1.72c-1.35-.14-2.64.8-3.33.8-.69 0-1.74-.78-2.86-.76a4.24 4.24 0 0 0-3.58 2.17c-1.53 2.65-.39 6.57 1.1 8.72.73 1.05 1.6 2.23 2.73 2.19 1.1-.04 1.51-.71 2.84-.71 1.32 0 1.7.71 2.86.69 1.18-.02 1.93-1.07 2.65-2.13a9.4 9.4 0 0 0 1.2-2.47 3.82 3.82 0 0 1-2.31-3.47zM14.2 6.13a3.8 3.8 0 0 0 .88-2.75 3.9 3.9 0 0 0-2.53 1.31 3.64 3.64 0 0 0-.9 2.65 3.23 3.23 0 0 0 2.55-1.21z"
      />
    </svg>
  );
}
