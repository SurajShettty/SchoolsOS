"use client";

import { useActionState } from "react";
import { Loader2 } from "lucide-react";
import { signUpSchool, type FormState } from "@/lib/actions";
import { keepValues } from "@/lib/keep-values";
import { TimeZoneInput } from "@/components/time-zone-input";

export function SignupForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(signUpSchool, {});

  return (
    <form onSubmit={keepValues(action)} className="mt-8 space-y-4">
      <TimeZoneInput />
      <div>
        <label htmlFor="schoolName" className="label">School name</label>
        <input id="schoolName" name="schoolName" required minLength={3} maxLength={120} autoComplete="organization" className="input" placeholder="e.g. Riverside Public School" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="name" className="label">Your name</label>
          <input id="name" name="name" required maxLength={100} autoComplete="name" className="input" />
        </div>
        <div>
          <label htmlFor="title" className="label">
            Your role <span className="font-normal text-slate-400">(optional)</span>
          </label>
          <input id="title" name="title" maxLength={60} autoComplete="organization-title" className="input" placeholder="Principal" />
        </div>
      </div>
      <div>
        <label htmlFor="email" className="label">Work email</label>
        <input id="email" name="email" type="email" required maxLength={200} autoComplete="email" className="input" placeholder="you@school.edu" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="password" className="label">Password</label>
          <input id="password" name="password" type="password" required minLength={8} autoComplete="new-password" className="input" aria-describedby="password-hint" />
        </div>
        <div>
          <label htmlFor="confirm" className="label">Confirm password</label>
          <input id="confirm" name="confirm" type="password" required minLength={8} autoComplete="new-password" className="input" />
        </div>
      </div>
      <p id="password-hint" className="-mt-2 text-xs text-slate-400">At least 8 characters.</p>

      {/* Left empty by people; bots that fill every field are turned away. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor="website">Website</label>
        <input id="website" name="website" tabIndex={-1} autoComplete="off" />
      </div>

      {state.error && (
        <p role="alert" className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">{state.error}</p>
      )}
      <button type="submit" disabled={pending} className="btn-primary w-full">
        {pending && <Loader2 className="h-4 w-4 animate-spin" />}
        Create school
      </button>
      <p className="text-center text-xs text-slate-400">You&apos;ll be the school&apos;s admin. You can add more admins later.</p>
    </form>
  );
}
