"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Loader2, MailCheck } from "lucide-react";
import { requestPasswordReset, type FormState } from "@/lib/actions";
import { keepValues } from "@/lib/keep-values";

export function ForgotForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(requestPasswordReset, {});

  if (state.ok) {
    return (
      <div className="text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
          <MailCheck className="h-6 w-6" />
        </span>
        <p className="mt-4 text-sm text-slate-600">
          If that email has an account, a reset link is on its way. It works for 1 hour. Check your spam folder if you don&apos;t see it.
        </p>
        <Link href="/login" className="btn-ghost mt-6 w-full">Back to sign in</Link>
      </div>
    );
  }

  return (
    <form onSubmit={keepValues(action)} className="space-y-4">
      <div>
        <label htmlFor="email" className="label">Email</label>
        <input id="email" name="email" type="email" autoComplete="email" required className="input" placeholder="you@school.edu" />
      </div>
      {state.error && <p role="alert" className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">{state.error}</p>}
      <button type="submit" disabled={pending} className="btn-primary w-full">
        {pending && <Loader2 className="h-4 w-4 animate-spin" />}
        Send reset link
      </button>
      <Link href="/login" className="block text-center text-sm text-slate-500 hover:text-slate-800">Back to sign in</Link>
    </form>
  );
}
