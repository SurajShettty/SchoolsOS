"use client";

import { useState, useTransition } from "react";
import { BarChart3, Check, ChevronDown, Loader2, Lock, LockOpen } from "lucide-react";
import { getPollDetails, setPollClosed, votePoll } from "@/lib/poll-actions";
import type { PollDetails, PollView } from "@/lib/queries";
import { eventParts } from "@/lib/format";

/** A poll's options: vote, see results once you have, and (for whoever asked, and admins) see who picked what. */
export function Poll({ postId, poll, question, askedBy, timeZone }: {
  postId: number; poll: PollView; question: string; askedBy: string; timeZone: string | null;
}) {
  // The latest answer from an action, until the server sends a newer poll.
  const [local, setLocal] = useState<{ base: PollView; poll: PollView } | null>(null);
  const p = local && local.base === poll ? local.poll : poll;
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [details, setDetails] = useState<PollDetails | null>(null);
  const [showDetails, setShowDetails] = useState(false);

  const run = (fn: () => Promise<{ error?: string; poll?: PollView }>, optionId: number | null = null) => {
    setError(null);
    setBusy(optionId);
    start(async () => {
      const res = await fn();
      if (res.error) setError(res.error);
      if (res.poll) {
        setLocal({ base: poll, poll: res.poll });
        if (showDetails) setDetails(await getPollDetails(postId));
      }
      setBusy(null);
    });
  };

  const pick = (id: number) => {
    const has = p.mine.includes(id);
    const next = p.multi ? (has ? p.mine.filter((x) => x !== id) : [...p.mine, id]) : has ? [] : [id];
    run(() => votePoll(postId, next), id);
  };

  const toggleDetails = () => {
    const open = !showDetails;
    setShowDetails(open);
    if (open) start(async () => setDetails(await getPollDetails(postId)));
  };

  const results = p.voters !== null;
  const max = Math.max(1, ...p.options.map((o) => o.votes ?? 0));
  // Several picks each: a share of the people who voted. One pick: a share of the votes (the same thing).
  const total = p.multi ? (p.voters ?? 0) : p.options.reduce((n, o) => n + (o.votes ?? 0), 0);
  const close = p.closesAt ? eventParts(p.closesAt, timeZone) : null;
  const firstName = askedBy.split(" ")[0];

  return (
    <div className="mt-4 rounded-xl border border-sky-100 bg-sky-50/40 p-3">
      <p className="mb-2.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
        <span className="font-medium text-sky-800">{p.multi ? "Pick any that suit you" : "Pick one"}</span>
        <span aria-hidden>·</span>
        {p.closed ? (
          <span className="inline-flex items-center gap-1 font-medium text-slate-600"><Lock className="h-3 w-3" /> Closed</span>
        ) : close ? (
          <span>Closes {close.full}, {close.time}</span>
        ) : (
          <span>Open</span>
        )}
      </p>

      <div className="space-y-1.5" role="group" aria-label={question}>
        {p.options.map((o) => {
          const chosen = p.mine.includes(o.id);
          const share = total ? Math.round(((o.votes ?? 0) / total) * 100) : 0;
          const leading = results && (o.votes ?? 0) === max && (o.votes ?? 0) > 0;
          const Mark = (
            <span
              aria-hidden
              className={`flex h-4 w-4 shrink-0 items-center justify-center ring-1 ring-inset ${p.multi ? "rounded" : "rounded-full"} ${
                chosen ? "bg-sky-600 text-white ring-sky-600" : "bg-white ring-slate-300"
              }`}
            >
              {busy === o.id ? <Loader2 className="h-3 w-3 animate-spin text-sky-600" /> : chosen && <Check className="h-3 w-3" strokeWidth={3} />}
            </span>
          );
          const inner = (
            <>
              {results && (
                <span
                  aria-hidden
                  className={`absolute inset-y-0 left-0 rounded-lg transition-[width] duration-500 ${chosen ? "bg-sky-200/70" : leading ? "bg-sky-100" : "bg-slate-100"}`}
                  style={{ width: `${share}%` }}
                />
              )}
              <span className="relative flex min-w-0 flex-1 items-center gap-2.5">
                {(p.canVote || chosen) && Mark}
                <span className={`min-w-0 break-words ${chosen ? "font-semibold text-slate-900" : "text-slate-800"}`}>{o.label}</span>
              </span>
              {results && (
                <span className="relative shrink-0 text-xs tabular-nums text-slate-600">
                  <span className="font-semibold text-slate-800">{share}%</span> · {o.votes}
                </span>
              )}
            </>
          );
          const cls = "relative flex w-full items-center gap-3 overflow-hidden rounded-lg bg-white px-3 py-2.5 text-left text-sm ring-1 ring-inset transition";
          return p.canVote ? (
            <button
              key={o.id}
              type="button"
              onClick={() => pick(o.id)}
              disabled={pending}
              aria-pressed={chosen}
              aria-label={`${o.label}${results ? `, ${o.votes} ${o.votes === 1 ? "vote" : "votes"}` : ""}`}
              className={`${cls} ${chosen ? "ring-sky-400" : "ring-slate-200 hover:ring-sky-300"} disabled:cursor-wait`}
            >
              {inner}
            </button>
          ) : (
            <div key={o.id} className={`${cls} ${chosen ? "ring-sky-300" : "ring-slate-200"}`}>{inner}</div>
          );
        })}
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <BarChart3 className="h-3.5 w-3.5" />
          {results ? `${p.voters} ${p.voters === 1 ? "person has" : "people have"} voted` : "Vote to see the results"}
        </span>
        {p.canVote && p.mine.length > 0 && (
          <span>{p.multi ? "Tap to change your picks." : "Tap another to change, or yours to take it back."}</span>
        )}
        {!p.canManage && <span className="basis-full">Only {firstName} and the school&apos;s admins see who voted for what.</span>}
        {p.canManage && (
          <span className="ml-auto flex gap-1">
            <button
              type="button"
              onClick={toggleDetails}
              aria-expanded={showDetails}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 font-medium text-sky-800 hover:bg-white"
            >
              See who voted <ChevronDown className={`h-3.5 w-3.5 transition ${showDetails ? "rotate-180" : ""}`} />
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => setPollClosed(postId, !p.closed))}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 font-medium text-slate-600 hover:bg-white"
            >
              {p.closed ? <><LockOpen className="h-3.5 w-3.5" /> Reopen</> : <><Lock className="h-3.5 w-3.5" /> Close poll</>}
            </button>
          </span>
        )}
      </div>
      {error && <p role="alert" className="mt-2 text-xs text-rose-600">{error}</p>}

      {showDetails && (
        <div className="mt-3 space-y-3 rounded-lg bg-white p-3 ring-1 ring-slate-100" aria-label="Who voted">
          {!details ? (
            <p className="flex items-center gap-2 text-xs text-slate-500"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading…</p>
          ) : (
            <>
              {details.options.map((o) => (
                <div key={o.id}>
                  <p className="text-xs font-semibold text-slate-700">{o.label} <span className="font-normal text-slate-400">({o.voters.length})</span></p>
                  <p className="mt-0.5 text-sm text-slate-600">{o.voters.length ? o.voters.map((v) => v.name).join(", ") : "Nobody yet"}</p>
                </div>
              ))}
              {details.noVote.length > 0 && (
                <div className="border-t border-slate-100 pt-2.5">
                  <p className="text-xs font-semibold text-slate-700">Parents who haven&apos;t voted <span className="font-normal text-slate-400">({details.noVote.length})</span></p>
                  <p className="mt-0.5 text-sm text-slate-500">{details.noVote.map((v) => v.name).join(", ")}</p>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
