"use client";

import { useState, useTransition } from "react";
import { Check, Copy, Loader2, Send } from "lucide-react";
import { resendParentInvites } from "@/lib/actions";

/** Bulk follow-up: resend every never-signed-in parent their invite, or copy the listed emails. */
export function EngagementActions({ emails, neverCount }: { emails: string[]; neverCount: number }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(emails.join(", "));
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    } catch {
      setMsg({ ok: false, text: "Couldn't copy. Select the emails in the list instead." });
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {neverCount > 0 && (
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              setMsg(null);
              const res = await resendParentInvites();
              setMsg(res.error ? { ok: false, text: res.error } : { ok: true, text: `Invites sent to ${res.sent} ${res.sent === 1 ? "parent" : "parents"}.` });
            })
          }
          className="btn-primary px-3 py-2 text-sm"
        >
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          Resend invites to {neverCount} who never signed in
        </button>
      )}
      {emails.length > 0 && (
        <button type="button" onClick={copy} className="btn bg-white px-3 py-2 text-sm text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50">
          {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
          {copied ? "Copied" : `Copy ${emails.length} ${emails.length === 1 ? "email" : "emails"}`}
        </button>
      )}
      {msg && <p role={msg.ok ? "status" : "alert"} className={`w-full text-sm ${msg.ok ? "text-emerald-600" : "text-rose-600"}`}>{msg.text}</p>}
    </div>
  );
}
