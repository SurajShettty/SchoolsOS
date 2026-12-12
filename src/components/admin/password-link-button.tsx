"use client";

import { useState, useTransition } from "react";
import { Check, Loader2, Mail } from "lucide-react";
import { sendPasswordLink } from "@/lib/actions";

/** Emails someone a fresh "set your password" link. */
/** `label`: show text (e.g. "Resend invite") beside the icon instead of an icon-only button. */
export function PasswordLinkButton({ userId, name, label }: { userId: number; name: string; label?: string }) {
  const [pending, start] = useTransition();
  const [done, setDone] = useState(false);
  return (
    <button
      onClick={() =>
        start(async () => {
          const res = await sendPasswordLink(userId);
          if (res.ok) {
            setDone(true);
            setTimeout(() => setDone(false), 4000);
          } else alert(res.error);
        })
      }
      disabled={pending}
      className={`inline-flex items-center gap-1.5 rounded-lg transition disabled:opacity-50 ${label ? "shrink-0 whitespace-nowrap px-2.5 py-1.5 text-xs font-medium ring-1 ring-slate-200" : "p-1.5"} ${
        done ? "text-emerald-600" : label ? "bg-white text-brand-700 hover:bg-brand-50" : "text-slate-400 hover:bg-brand-50 hover:text-brand-600"
      }`}
      aria-label={label ? (done ? `Sent to ${name}` : `${label} to ${name}`) : `Email ${name} a link to set their password`}
      title={done ? "Link sent" : "Email a link to set their password"}
    >
      {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : done ? <Check className="h-4 w-4" /> : <Mail className="h-4 w-4" />}
      {label && (done ? "Sent" : label)}
    </button>
  );
}
