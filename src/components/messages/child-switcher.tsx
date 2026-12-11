"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, Loader2 } from "lucide-react";
import { startConversation } from "@/lib/message-actions";
import type { SiblingThread } from "@/lib/messages";

/**
 * "About Aarav ▾": when a teacher and parent share more than one child, switch to (or start)
 * the conversation about another of them. Each child keeps its own thread.
 */
export function ChildSwitcher({
  current,
  siblings,
  otherPersonId,
}: {
  current: { id: number; name: string };
  siblings: SiblingThread[];
  otherPersonId: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pendingId, setPendingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();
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

  const otherUnread = siblings.filter((s) => s.student.id !== current.id).reduce((n, s) => n + s.unread, 0);

  const choose = (s: SiblingThread) => {
    if (s.student.id === current.id) return setOpen(false);
    setError(null);
    setPendingId(s.student.id);
    start(async () => {
      let id = s.conversationId;
      if (!id) {
        const res = await startConversation(s.student.id, otherPersonId);
        if (!res.id) {
          setError(res.error ?? "Couldn't open that conversation.");
          setPendingId(null);
          return;
        }
        id = res.id;
      }
      setOpen(false);
      setPendingId(null);
      router.push(`/messages/${id}`);
    });
  };

  return (
    <div ref={ref} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`About ${current.name}. Switch child`}
        className="-mx-1 inline-flex items-center gap-1 rounded-md px-1 py-0.5 text-xs font-medium text-brand-700 transition hover:bg-brand-50"
      >
        About {current.name}
        <ChevronDown className={`h-3.5 w-3.5 transition ${open ? "rotate-180" : ""}`} />
        {otherUnread > 0 && (
          <span className="ml-0.5 h-2 w-2 rounded-full bg-rose-500" aria-label="Unread messages about another child" />
        )}
      </button>

      {open && (
        <div className="absolute left-0 z-30 mt-1.5 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg" role="listbox" aria-label="Choose a child">
          <p className="px-3 pt-1.5 pb-1 text-[11px] font-medium text-slate-400">Each child has a separate conversation</p>
          {siblings.map((s) => {
            const isCurrent = s.student.id === current.id;
            return (
              <button
                key={s.student.id}
                type="button"
                role="option"
                aria-selected={isCurrent}
                disabled={pendingId !== null}
                onClick={() => choose(s)}
                className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm transition disabled:opacity-60 ${
                  isCurrent ? "bg-brand-50/60" : "hover:bg-slate-50"
                }`}
              >
                <span className="min-w-0 flex-1">
                  <span className={`block truncate ${isCurrent ? "font-semibold text-slate-900" : "text-slate-800"}`}>{s.student.name}</span>
                  <span className="block truncate text-xs text-slate-500">
                    {s.student.className ?? "No class"}
                    {!isCurrent && !s.conversationId && " · No messages yet"}
                  </span>
                </span>
                {pendingId === s.student.id ? (
                  <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
                ) : isCurrent ? (
                  <Check className="h-4 w-4 text-brand-600" />
                ) : s.unread > 0 ? (
                  <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-600 px-1.5 text-[11px] font-semibold text-white">
                    {s.unread}
                  </span>
                ) : null}
              </button>
            );
          })}
          {error && <p className="px-3 py-2 text-xs text-rose-600">{error}</p>}
        </div>
      )}
    </div>
  );
}
