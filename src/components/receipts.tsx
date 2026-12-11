"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { BellRing, CheckCheck, Eye, Loader2, X } from "lucide-react";
import { getReceipts, remindUnread } from "@/lib/actions";
import type { ReceiptView } from "@/lib/queries";
import { Avatar } from "./avatar";

/** "Seen by 3 of 5 parents" bar with a panel listing who has and hasn't seen the post. */
export function ReceiptButton({ postId, seen, total }: { postId: number; seen: number; total: number }) {
  const [open, setOpen] = useState(false);
  const pct = Math.round((seen / total) * 100);
  const all = seen === total;

  return (
    <div className="px-4 pb-3 sm:px-5">
      <button
        onClick={() => setOpen(true)}
        className="flex w-full items-center gap-3 rounded-xl bg-slate-50 px-3.5 py-2.5 text-left transition hover:bg-slate-100"
      >
        {all ? <CheckCheck className="h-4 w-4 shrink-0 text-emerald-600" /> : <Eye className="h-4 w-4 shrink-0 text-slate-400" />}
        <span className="text-xs font-medium text-slate-600">
          Seen by {seen} of {total} {total === 1 ? "parent" : "parents"}
        </span>
        <span className="ml-auto h-1.5 w-20 overflow-hidden rounded-full bg-slate-200 sm:w-28">
          <span className={`block h-full rounded-full ${all ? "bg-emerald-500" : "bg-brand-500"}`} style={{ width: `${pct}%` }} />
        </span>
      </button>
      {open && <ReceiptPanel postId={postId} onClose={() => setOpen(false)} />}
    </div>
  );
}

function ReceiptPanel({ postId, onClose }: { postId: number; onClose: () => void }) {
  const [data, setData] = useState<ReceiptView | null | undefined>(undefined);
  const [tab, setTab] = useState<"notSeen" | "seen">("notSeen");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const dialog = useRef<HTMLDivElement>(null);

  useEffect(() => {
    getReceipts(postId).then(setData);
  }, [postId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    dialog.current?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const remind = () =>
    start(async () => {
      const res = await remindUnread(postId);
      setMsg(res.error ? { ok: false, text: res.error } : { ok: true, text: `Reminder emailed to ${data?.notSeen.length} parents.` });
      getReceipts(postId).then(setData);
    });

  const list = data ? (tab === "seen" ? data.seen : data.notSeen) : [];

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/30 p-0 backdrop-blur-[2px] sm:items-center sm:p-4" onClick={onClose}>
      <div
        ref={dialog}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Who has seen this post"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[80vh] w-full flex-col rounded-t-2xl bg-white shadow-xl outline-none sm:max-w-md sm:rounded-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 className="font-semibold text-slate-900">Who&apos;s seen this</h2>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>

        {data === undefined ? (
          <div className="flex justify-center p-10"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>
        ) : data === null ? (
          <p className="p-5 text-sm text-slate-500">You can&apos;t see receipts for this post.</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-1 p-3">
              {(["notSeen", "seen"] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setTab(t)}
                  className={`rounded-lg py-2 text-sm font-medium transition ${tab === t ? "bg-slate-100 text-slate-900" : "text-slate-500"}`}
                >
                  {t === "seen" ? `Seen (${data.seen.length})` : `Not yet (${data.notSeen.length})`}
                </button>
              ))}
            </div>
            <ul className="min-h-24 flex-1 overflow-y-auto px-3 pb-2">
              {list.length === 0 ? (
                <li className="px-2 py-6 text-center text-sm text-slate-400">
                  {tab === "seen" ? "No one yet." : "Everyone has seen it 🎉"}
                </li>
              ) : (
                list.map((p: { id: number; name: string; readAt?: string }) => (
                  <li key={p.id} className="flex items-center gap-3 rounded-lg px-2 py-2">
                    <Avatar name={p.name} size="sm" />
                    <span className="flex-1 text-sm text-slate-800">{p.name}</span>
                    {p.readAt && (
                      <span className="text-xs text-slate-400">
                        {new Date(p.readAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                      </span>
                    )}
                  </li>
                ))
              )}
            </ul>
            {data.notSeen.length > 0 && (
              <div className="border-t border-slate-100 p-4">
                {msg && <p className={`mb-3 text-sm ${msg.ok ? "text-emerald-600" : "text-rose-600"}`}>{msg.text}</p>}
                <button onClick={remind} disabled={pending} className="btn-primary w-full">
                  {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <BellRing className="h-4 w-4" />}
                  Email a reminder to {data.notSeen.length} {data.notSeen.length === 1 ? "parent" : "parents"}
                </button>
                {data.lastReminderAt && (
                  <p className="mt-2 text-center text-xs text-slate-400">
                    Last reminder: {new Date(data.lastReminderAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                  </p>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
