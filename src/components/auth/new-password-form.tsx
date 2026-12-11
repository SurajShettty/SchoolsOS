"use client";

import { useActionState } from "react";
import { Loader2 } from "lucide-react";
import type { FormState } from "@/lib/actions";
import { keepValues } from "@/lib/keep-values";

/** "New password + confirm" form shared by reset, invite and first sign-in. */
export function NewPasswordForm({
  action,
  token,
  submitLabel,
}: {
  action: (s: FormState, fd: FormData) => Promise<FormState>;
  token?: string;
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(action, {});
  return (
    <form onSubmit={keepValues(formAction)} className="space-y-4">
      {token && <input type="hidden" name="token" value={token} />}
      <div>
        <label htmlFor="password" className="label">New password</label>
        <input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required className="input" />
        <p className="mt-1.5 text-xs text-slate-400">At least 8 characters.</p>
      </div>
      <div>
        <label htmlFor="confirm" className="label">Type it again</label>
        <input id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={8} required className="input" />
      </div>
      {state.error && <p role="alert" className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">{state.error}</p>}
      <button type="submit" disabled={pending} className="btn-primary w-full">
        {pending && <Loader2 className="h-4 w-4 animate-spin" />}
        {submitLabel}
      </button>
    </form>
  );
}
