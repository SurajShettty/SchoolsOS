"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, Lock, RotateCw, SendHorizontal } from "lucide-react";
import { pollConversation, sendMessage } from "@/lib/message-actions";
import type { ConversationDetail, MessageView, SiblingThread } from "@/lib/messages";
import { ChildSwitcher } from "./child-switcher";
import { useUnreadMessages } from "../unread-messages";
import { Avatar } from "../avatar";
import { RoleBadge } from "../badges";
import { OfficeHoursNotice } from "./office-hours-notice";
import type { OfficeStatus } from "@/lib/office-hours";

const POLL_MS = 4000;
const MAX = 2000;

type Local = MessageView & { status?: "sending" | "failed"; tempId?: string };

const dayKey = (iso: string) => new Date(iso).toDateString();
function dayLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(Date.now() - 86400_000);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
}
const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

export function ChatThread({
  conversation,
  initialMessages,
  myId,
  siblings,
  timeZone,
  officeStatus,
}: {
  conversation: ConversationDetail;
  /** The school's time zone, for the teacher's office hours. */
  timeZone: string;
  /** Whether the teacher is in office hours as the page was made; the notice updates itself after that. */
  officeStatus: OfficeStatus | null;
  initialMessages: MessageView[];
  myId: number;
  /** Children this teacher and parent share; more than one shows a switcher. */
  siblings: SiblingThread[];
}) {
  const router = useRouter();
  const { refresh: refreshUnread } = useUnreadMessages();
  const [messages, setMessages] = useState<Local[]>(initialMessages);
  const [otherReadAt, setOtherReadAt] = useState(conversation.otherReadAt);
  const [open, setOpen] = useState(conversation.open);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const nearBottom = useRef(true);
  const lastId = useRef(initialMessages.at(-1)?.id ?? 0);
  const seq = useRef(0); // ids for not-yet-saved messages

  // Reading this thread changes the unread badge.
  useEffect(() => {
    refreshUnread();
  }, [refreshUnread]);

  const merge = useCallback((incoming: MessageView[]) => {
    if (!incoming.length) return;
    setMessages((prev) => {
      const known = new Set(prev.filter((m) => m.id > 0).map((m) => m.id));
      const fresh = incoming.filter((m) => !known.has(m.id));
      return fresh.length ? [...prev, ...fresh] : prev;
    });
    lastId.current = Math.max(lastId.current, ...incoming.map((m) => m.id));
  }, []);

  // Poll for new messages while the tab is visible.
  useEffect(() => {
    let stopped = false;
    const tick = async () => {
      if (document.visibilityState !== "visible") return;
      const res = await pollConversation(conversation.id, lastId.current).catch(() => null);
      if (!res || stopped) return;
      setOtherReadAt(res.otherReadAt);
      setOpen(res.open);
      if (res.messages.some((m) => m.senderId !== myId)) {
        merge(res.messages);
        router.refresh(); // update the list preview
        refreshUnread();
      } else merge(res.messages);
    };
    const id = window.setInterval(tick, POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && tick();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [conversation.id, myId, merge, router, refreshUnread]);

  // Stay pinned to the newest message unless the user has scrolled up to read older ones.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && nearBottom.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const send = async (text: string, retryOf?: string) => {
    const body = text.trim();
    if (!body) return;
    setError(null);
    seq.current += 1;
    const tempId = retryOf ?? `t${seq.current}`;
    const optimistic: Local = { id: -seq.current, senderId: myId, body, createdAt: new Date().toISOString(), status: "sending", tempId };
    nearBottom.current = true;
    setMessages((prev) => (retryOf ? prev.map((m) => (m.tempId === retryOf ? optimistic : m)) : [...prev, optimistic]));
    const res = await sendMessage(conversation.id, body).catch(() => ({ error: "Couldn't send. Check your connection." }));
    if ("message" in res && res.message) {
      const sent = res.message;
      lastId.current = Math.max(lastId.current, sent.id);
      setMessages((prev) => {
        // The poll may already have delivered it.
        const withoutTemp = prev.filter((m) => m.tempId !== tempId);
        return withoutTemp.some((m) => m.id === sent.id) ? withoutTemp : [...withoutTemp, sent];
      });
    } else {
      setMessages((prev) => prev.map((m) => (m.tempId === tempId ? { ...m, status: "failed" } : m)));
      setError(res.error ?? "Couldn't send.");
    }
  };

  const submit = () => {
    const text = draft;
    if (!text.trim() || text.length > MAX) return;
    setDraft("");
    send(text);
    input.current?.focus();
  };

  const lastMine = [...messages].reverse().find((m) => m.senderId === myId && m.id > 0);
  const seen = lastMine && otherReadAt && new Date(otherReadAt) >= new Date(lastMine.createdAt);
  const { other, student } = conversation;

  return (
    <>
      <header className="flex items-center gap-3 border-b border-slate-100 px-3 py-3 sm:px-5">
        <Link href="/messages" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden" aria-label="All conversations">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <Avatar name={other.name} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate font-semibold text-slate-900">{other.name}</p>
            <RoleBadge role={other.role} />
          </div>
          <div className="flex min-w-0 items-center gap-1 text-xs text-slate-500">
            {siblings.length > 1 ? (
              <ChildSwitcher current={student} siblings={siblings} otherPersonId={other.id} />
            ) : (
              <span className="shrink-0">
                About <span className="font-medium text-brand-700">{student.name}</span>
              </span>
            )}
            <span className="truncate">
              {student.className && `· ${student.className}`}
              {other.title && ` · ${other.title}`}
            </span>
          </div>
        </div>
        <span className="hidden items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-500 sm:inline-flex" title="Only the two of you can see this conversation">
          <Lock className="h-3 w-3" /> Private
        </span>
      </header>

      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget;
          nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
        }}
        className="flex-1 overflow-y-auto bg-slate-50/50 px-3 py-4 sm:px-6"
      >
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <Avatar name={other.name} size="lg" />
            <p className="mt-3 text-sm font-medium text-slate-900">Start your conversation with {other.name.split(" ")[0]}</p>
            <p className="mt-1 max-w-xs text-xs text-slate-500">
              About {student.name}. Only the two of you can see these messages, not other parents and not the public feed.
            </p>
          </div>
        ) : (
          <ol className="space-y-1">
            {messages.map((m, i) => {
              const mine = m.senderId === myId;
              const prev = messages[i - 1];
              const next = messages[i + 1];
              const newDay = !prev || dayKey(prev.createdAt) !== dayKey(m.createdAt);
              const groupedWithNext = next && next.senderId === m.senderId && dayKey(next.createdAt) === dayKey(m.createdAt);
              return (
                <li key={m.tempId ?? m.id}>
                  {newDay && (
                    <p className="my-4 text-center text-[11px] font-medium text-slate-400" suppressHydrationWarning>
                      {dayLabel(m.createdAt)}
                    </p>
                  )}
                  <div className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                    <div className={`max-w-[80%] sm:max-w-[70%] ${groupedWithNext ? "" : "mb-2"}`}>
                      <div
                        className={`rounded-2xl px-3.5 py-2 text-[15px] leading-relaxed whitespace-pre-wrap break-words ${
                          mine
                            ? `bg-brand-600 text-white ${groupedWithNext ? "" : "rounded-br-md"} ${m.status ? "opacity-70" : ""}`
                            : `bg-white text-slate-800 ring-1 ring-slate-200/70 ${groupedWithNext ? "" : "rounded-bl-md"}`
                        }`}
                      >
                        {m.body}
                      </div>
                      {!groupedWithNext && (
                        <p className={`mt-1 px-1 text-[11px] text-slate-400 ${mine ? "text-right" : ""}`} suppressHydrationWarning>
                          {m.status === "sending" ? (
                            "Sending…"
                          ) : m.status === "failed" ? (
                            <button onClick={() => send(m.body, m.tempId)} className="inline-flex items-center gap-1 font-medium text-rose-600">
                              <AlertCircle className="h-3 w-3" /> Not sent. Tap to retry <RotateCw className="h-3 w-3" />
                            </button>
                          ) : (
                            <>
                              {timeLabel(m.createdAt)}
                              {mine && m.id === lastMine?.id && seen && " · Seen"}
                            </>
                          )}
                        </p>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>

      {open ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="border-t border-slate-100 p-3 sm:px-5"
        >
          {conversation.otherOfficeHours && officeStatus && (
            <OfficeHoursNotice
              hours={conversation.otherOfficeHours}
              timeZone={timeZone}
              name={other.name.split(" ")[0]}
              initial={officeStatus}
            />
          )}
          {error && <p className="mb-2 text-xs text-rose-600">{error}</p>}
          <div className="flex items-end gap-2">
            <textarea
              ref={input}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  submit();
                }
              }}
              rows={Math.min(5, Math.max(1, draft.split("\n").length))}
              maxLength={MAX}
              placeholder={`Message ${other.name.split(" ")[0]}…`}
              aria-label="Message"
              className="input max-h-40 resize-none rounded-2xl py-2.5"
            />
            <button
              type="submit"
              disabled={!draft.trim()}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white transition hover:bg-brand-700 disabled:opacity-40"
              aria-label="Send"
            >
              <SendHorizontal className="h-[18px] w-[18px]" />
            </button>
          </div>
          <p className="mt-1.5 hidden text-[11px] text-slate-400 sm:block">Enter to send · Shift + Enter for a new line</p>
        </form>
      ) : (
        <p className="flex items-center justify-center gap-2 border-t border-slate-100 p-4 text-center text-xs text-slate-500">
          <Lock className="h-3.5 w-3.5" />
          This conversation is closed because {other.role === "TEACHER" ? "the teacher no longer teaches" : "this parent is no longer linked to"} {student.name}. You can still read it.
        </p>
      )}
    </>
  );
}
