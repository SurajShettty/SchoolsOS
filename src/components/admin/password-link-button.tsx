"use client";

import { useState, useTransition } from "react";
import { Check, Loader2, Mail } from "lucide-react";
import { sendPasswordLink } from "@/lib/actions";

/** Emails someone a fresh "set your password" link. */
export function PasswordLinkButton({ userId, name }: { userId: number; name: string }) {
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
      className={`rounded-lg p-1.5 transition disabled:opacity-50 ${done ? "text-emerald-600" : "text-slate-400 hover:bg-brand-50 hover:text-brand-600"}`}
      aria-label={`Email ${name} a link to set their password`}
      title={done ? "Link sent" : "Email a link to set their password"}
    >
      {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : done ? <Check className="h-4 w-4" /> : <Mail className="h-4 w-4" />}
    </button>
  );
}
