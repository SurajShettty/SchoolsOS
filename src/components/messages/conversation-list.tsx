"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { PenSquare } from "lucide-react";
import type { ConversationSummary, ContactGroup } from "@/lib/messages";
import type { Role } from "@/lib/auth";
import { Avatar } from "../avatar";
import { NewMessageDialog } from "./new-message-dialog";

type Item = ConversationSummary & { ago: string };

export function ConversationList({
  conversations,
  contacts,
  myId,
  role,
}: {
  conversations: Item[];
  contacts: ContactGroup[];
  myId: number;
  role: Role;
}) {
  const pathname = usePathname();
  const activeId = Number(pathname.split("/")[2]) || null;
  const [composing, setComposing] = useState(false);

  return (
    <>
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-4">
        <h1 className="text-lg font-semibold tracking-tight text-slate-900">Messages</h1>
        <button onClick={() => setComposing(true)} className="btn-primary px-3 py-2 text-xs">
          <PenSquare className="h-4 w-4" /> New
        </button>
      </div>

      {conversations.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
          <p className="text-sm font-medium text-slate-900">No conversations yet</p>
          <p className="mt-1 text-sm text-slate-500">
            {role === "PARENT"
              ? "Message your child's teacher about anything you'd rather not post publicly."
              : "Message a parent about their child, privately."}
          </p>
          <button onClick={() => setComposing(true)} className="btn-ghost mt-4 ring-1 ring-slate-200">
            Start a conversation
          </button>
        </div>
      ) : (
        <ul className="flex-1 overflow-y-auto p-2">
          {conversations.map((c) => {
            const active = c.id === activeId;
            const unread = active ? 0 : c.unread;
            const preview = c.lastMessage
              ? (c.lastMessage.senderId === myId ? "You: " : "") + c.lastMessage.body
              : "No messages yet";
            return (
              <li key={c.id}>
                <Link
                  href={`/messages/${c.id}`}
                  className={`flex gap-3 rounded-xl px-3 py-3 transition ${active ? "bg-brand-50" : "hover:bg-slate-50"}`}
                >
                  <Avatar name={c.other.name} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className={`truncate text-sm ${unread ? "font-semibold text-slate-900" : "font-medium text-slate-800"}`}>
                        {c.other.name}
                      </p>
                      <span className="shrink-0 text-[11px] text-slate-400">{c.ago}</span>
                    </div>
                    <p className="truncate text-xs text-brand-700">About {c.student.name}</p>
                    <div className="mt-0.5 flex items-center gap-2">
                      <p className={`flex-1 truncate text-xs ${unread ? "font-medium text-slate-800" : "text-slate-500"}`}>{preview}</p>
                      {unread > 0 && (
                        <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-600 px-1.5 text-[11px] font-semibold text-white">
                          {unread}
                        </span>
                      )}
                    </div>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {composing && <NewMessageDialog contacts={contacts} role={role} onClose={() => setComposing(false)} />}
    </>
  );
}
