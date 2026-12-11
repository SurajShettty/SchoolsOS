"use client";

import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { Loader2, SmilePlus, ThumbsUp, X } from "lucide-react";
import { getReactions, setReaction } from "@/lib/actions";
import type { Reactor } from "@/lib/queries";
import { REACTIONS, reactionMeta, type Reaction, type ReactionSummary } from "@/lib/reactions";
import { Avatar } from "./avatar";
import { RoleBadge } from "./badges";

function apply(s: ReactionSummary, next: Reaction | null): ReactionSummary {
  const counts = { ...s.counts };
  if (s.mine) counts[s.mine] = (counts[s.mine] ?? 1) - 1;
  if (next) counts[next] = (counts[next] ?? 0) + 1;
  for (const k of Object.keys(counts) as Reaction[]) if (!counts[k]) delete counts[k];
  return { counts, mine: next, total: s.total + (next ? 1 : 0) - (s.mine ? 1 : 0) };
}

/**
 * The Like button (with its picker), then `children` (the other footer actions),
 * then a summary of everyone's reactions that opens the list of who reacted.
 */
export function Reactions({
  postId,
  summary,
  children,
  trailing,
}: {
  postId: number;
  summary: ReactionSummary;
  children?: React.ReactNode;
  /** Shown at the far right of the row, after the reaction count. */
  trailing?: React.ReactNode;
}) {
  const [state, setOptimistic] = useOptimistic(summary, apply);
  const [, start] = useTransition();
  const [error, setError] = useState(false);
  const [showWho, setShowWho] = useState(false);

  const choose = (r: Reaction) => {
    const next = state.mine === r ? null : r; // choosing your current reaction removes it
    setError(false);
    start(async () => {
      setOptimistic(next);
      const res = await setReaction(postId, next);
      if (res.error) setError(true);
    });
  };

  const top = REACTIONS.filter((r) => state.counts[r.key]).sort(
    (a, b) => (state.counts[b.key] ?? 0) - (state.counts[a.key] ?? 0),
  );

  return (
    <>
      <ReactButton mine={state.mine} onChoose={choose} />
      {children}
      <span className="ml-auto" aria-hidden />
      {state.total > 0 && (
        <button
          onClick={() => setShowWho(true)}
          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm text-slate-500 transition hover:bg-slate-50"
          aria-label={`${state.total} ${state.total === 1 ? "reaction" : "reactions"}: see who reacted`}
        >
          <span className="flex -space-x-1" aria-hidden>
            {top.slice(0, 3).map((r) => (
              <span key={r.key} className="flex h-5 w-5 items-center justify-center rounded-full bg-white text-[13px] ring-2 ring-white">
                {r.emoji}
              </span>
            ))}
          </span>
          {state.total}
        </button>
      )}
      {error && <span className="text-xs text-rose-600">Couldn&apos;t save. Try again.</span>}
      {trailing}
      {showWho && <WhoReacted postId={postId} onClose={() => setShowWho(false)} />}
    </>
  );
}

/**
 * One tap gives 👍 (or takes your reaction back). The other reactions open from the
 * smiley button, by hovering on a computer, or by pressing and holding on a phone.
 */
function ReactButton({ mine, onChoose }: { mine: Reaction | null; onChoose: (r: Reaction) => void }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const held = useRef(false);
  const current = mine ? reactionMeta(mine) : null;
  const like = reactionMeta("like");

  const later = (fn: () => void, ms: number) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(fn, ms);
  };
  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
  };

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => !wrap.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  useEffect(() => cancel, []);

  return (
    <div
      ref={wrap}
      className="relative flex items-center"
      // Computer: hovering opens the picker after a moment.
      onPointerEnter={(e) => e.pointerType === "mouse" && later(() => setOpen(true), 450)}
      onPointerLeave={(e) => e.pointerType === "mouse" && later(() => setOpen(false), 300)}
    >
      <button
        type="button"
        // Phone: press and hold opens the picker instead of liking.
        onPointerDown={(e) => {
          if (e.pointerType === "mouse") return;
          held.current = false;
          later(() => {
            held.current = true;
            setOpen(true);
          }, 450);
        }}
        onPointerUp={(e) => e.pointerType !== "mouse" && !held.current && cancel()}
        onPointerCancel={cancel}
        onContextMenu={(e) => e.preventDefault()}
        onClick={() => {
          if (held.current) {
            held.current = false;
            return;
          }
          cancel();
          setOpen(false);
          onChoose(mine ?? "like"); // choosing your current reaction removes it
        }}
        aria-pressed={!!current}
        aria-label={current ? `Your reaction: ${current.label}. Remove it` : like.label}
        className={`inline-flex items-center gap-1.5 rounded-lg py-2 pr-2 pl-3 text-sm font-medium transition select-none [-webkit-touch-callout:none] hover:bg-slate-50 ${
          current ? "text-brand-700" : "text-slate-500"
        }`}
      >
        {current ? (
          <span className="text-[17px] leading-none">{current.emoji}</span>
        ) : (
          <ThumbsUp className="h-[18px] w-[18px]" />
        )}
        {current ? current.label : like.label}
      </button>
      <button
        type="button"
        onClick={() => {
          cancel();
          setOpen((o) => !o);
        }}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label="More reactions"
        title="More reactions"
        className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-50 hover:text-slate-600"
      >
        <SmilePlus className="h-4 w-4" />
      </button>

      {open && (
        <div
          role="group"
          aria-label="Choose a reaction"
          className="absolute bottom-full left-0 z-20 mb-1 flex gap-0.5 rounded-full border border-slate-200 bg-white p-1 shadow-lg"
        >
          {REACTIONS.map((r) => (
            <button
              key={r.key}
              type="button"
              onClick={() => {
                onChoose(r.key);
                setOpen(false);
              }}
              title={mine === r.key ? `Remove ${r.label}` : r.label}
              aria-label={r.label}
              aria-pressed={mine === r.key}
              className={`flex h-10 w-10 items-center justify-center rounded-full text-[22px] transition hover:-translate-y-0.5 hover:scale-125 hover:bg-slate-50 focus-visible:scale-125 ${
                mine === r.key ? "bg-brand-50 ring-1 ring-brand-200" : ""
              }`}
            >
              {r.emoji}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function WhoReacted({ postId, onClose }: { postId: number; onClose: () => void }) {
  const [people, setPeople] = useState<Reactor[] | null | undefined>(undefined);
  const [tab, setTab] = useState<Reaction | "all">("all");

  useEffect(() => {
    getReactions(postId).then(setPeople);
  }, [postId]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);

  const used = people ? REACTIONS.filter((r) => people.some((p) => p.reaction === r.key)) : [];
  const list = people ? (tab === "all" ? people : people.filter((p) => p.reaction === tab)) : [];

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/30 backdrop-blur-[2px] sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Reactions"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[80vh] w-full flex-col rounded-t-2xl bg-white shadow-xl sm:max-w-sm sm:rounded-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 className="font-semibold text-slate-900">Reactions</h2>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>
        {people === undefined ? (
          <div className="flex justify-center p-10"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>
        ) : people === null ? (
          <p className="p-5 text-sm text-slate-500">This post is no longer available.</p>
        ) : (
          <>
            <div className="flex gap-1 overflow-x-auto p-3" role="tablist">
              {[{ key: "all" as const, label: `All ${people.length}` }, ...used.map((r) => ({
                key: r.key,
                label: `${r.emoji} ${people.filter((p) => p.reaction === r.key).length}`,
              }))].map((t) => (
                <button
                  key={t.key}
                  role="tab"
                  aria-selected={tab === t.key}
                  onClick={() => setTab(t.key)}
                  className={`rounded-full px-3 py-1.5 text-sm font-medium whitespace-nowrap transition ${
                    tab === t.key ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <ul className="flex-1 overflow-y-auto px-3 pb-4">
              {list.map((p) => (
                <li key={p.id} className="flex items-center gap-3 rounded-lg px-2 py-2">
                  <div className="relative">
                    <Avatar name={p.name} size="sm" />
                    <span className="absolute -right-1 -bottom-1 text-[13px]" aria-label={reactionMeta(p.reaction).label}>
                      {reactionMeta(p.reaction).emoji}
                    </span>
                  </div>
                  <span className="flex-1 text-sm text-slate-800">{p.name}</span>
                  <RoleBadge role={p.role} />
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
