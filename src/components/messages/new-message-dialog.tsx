"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, Loader2, Search, X } from "lucide-react";
import { startConversation } from "@/lib/message-actions";
import type { ContactGroup } from "@/lib/messages";
import type { Role } from "@/lib/auth";
import { Avatar } from "../avatar";

/** Pick a child, then the teacher (for parents) or parent (for teachers) to message about them. */
export function NewMessageDialog({ contacts, role, onClose }: { contacts: ContactGroup[]; role: Role; onClose: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [, start] = useTransition();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const groups = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return contacts;
    return contacts
      .map((g) =>
        g.student.name.toLowerCase().includes(s) || (g.student.className ?? "").toLowerCase().includes(s)
          ? g
          : { ...g, people: g.people.filter((p) => p.name.toLowerCase().includes(s)) },
      )
      .filter((g) => g.people.length);
  }, [contacts, q]);

  const open = (studentId: number, personId: number) => {
    const key = `${studentId}-${personId}`;
    setPendingKey(key);
    setError(null);
    start(async () => {
      const res = await startConversation(studentId, personId);
      if (res.id) {
        onClose();
        router.push(`/messages/${res.id}`);
      } else {
        setError(res.error ?? "Something went wrong.");
        setPendingKey(null);
      }
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/30 backdrop-blur-[2px] sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="New message"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[85vh] w-full flex-col rounded-t-2xl bg-white shadow-xl sm:max-w-md sm:rounded-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 className="font-semibold text-slate-900">New message</h2>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={role === "PARENT" ? "Search children or teachers" : "Search students, classes or parents"}
              className="input pl-9"
            />
          </div>
        </div>
        {error && <p className="mx-4 mb-2 rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">{error}</p>}
        <div className="flex-1 overflow-y-auto px-3 pb-4">
          {groups.length === 0 ? (
            <p className="px-2 py-8 text-center text-sm text-slate-500">
              {contacts.length === 0
                ? role === "PARENT"
                  ? "No teachers are linked to your children yet. The school office can set this up."
                  : "None of your students have parents linked yet."
                : "No matches."}
            </p>
          ) : (
            groups.map((g) => (
              <div key={g.student.id} className="mt-2">
                <p className="px-2 py-1.5 text-xs font-medium text-slate-500">
                  About <span className="text-slate-800">{g.student.name}</span>
                  {g.student.className && ` · ${g.student.className}`}
                </p>
                <ul>
                  {g.people.map((p) => {
                    const key = `${g.student.id}-${p.id}`;
                    return (
                      <li key={p.id}>
                        <button
                          onClick={() => open(g.student.id, p.id)}
                          disabled={pendingKey !== null}
                          className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition hover:bg-slate-50 disabled:opacity-60"
                        >
                          <Avatar name={p.name} size="sm" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium text-slate-900">{p.name}</span>
                            <span className="block truncate text-xs text-slate-500">{p.title ?? (role === "PARENT" ? "Teacher" : "Parent")}</span>
                          </span>
                          {pendingKey === key ? (
                            <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
                          ) : (
                            <ChevronRight className="h-4 w-4 text-slate-300" />
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
