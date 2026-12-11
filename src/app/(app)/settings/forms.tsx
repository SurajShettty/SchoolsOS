"use client";

import { useActionState, useEffect, useRef } from "react";
import { Bell, CheckCircle2, KeyRound, Loader2, School } from "lucide-react";
import { changePassword, updateNotifications, updateSchool, type FormState } from "@/lib/actions";
import { keepValues } from "@/lib/keep-values";

const OPTIONS = [
  { value: "important", label: "Announcements, events, polls and permission requests", hint: "Recommended. Skips everyday class updates. Includes new private messages." },
  { value: "all", label: "Every post", hint: "Including photos and class updates, plus new private messages." },
  { value: "none", label: "Only permission requests", hint: "When your child needs your yes or no, you'll still hear about it. Everything else waits until you open SchoolsOS." },
] as const;

function Saved({ state, pending, text }: { state: FormState; pending: boolean; text: string }) {
  if (state.error) return <p role="alert" className="text-sm text-rose-600">{state.error}</p>;
  if (state.ok && !pending)
    return (
      <p className="flex items-center gap-1.5 text-sm text-emerald-600">
        <CheckCircle2 className="h-4 w-4" /> {text}
      </p>
    );
  return null;
}

export function NotificationsForm({ current }: { current: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(updateNotifications, {});
  return (
    <form action={action} className="card p-5">
      <div className="flex items-center gap-2">
        <Bell className="h-4 w-4 text-brand-600" />
        <h2 className="text-sm font-semibold text-slate-900">What to notify you about</h2>
      </div>
      <p className="mt-1 text-sm text-slate-500">By email, and on devices where you&apos;ve turned notifications on.</p>
      <div className="mt-4 space-y-2">
        {OPTIONS.map((o) => (
          <label
            key={o.value}
            className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3.5 transition has-[:checked]:border-brand-500 has-[:checked]:bg-brand-50/50"
          >
            <input type="radio" name="notify" value={o.value} defaultChecked={current === o.value} className="mt-0.5 h-4 w-4 accent-brand-600" />
            <span>
              <span className="block text-sm font-medium text-slate-900">{o.label}</span>
              <span className="block text-xs text-slate-500">{o.hint}</span>
            </span>
          </label>
        ))}
      </div>
      <div className="mt-4 flex items-center gap-4">
        <button type="submit" disabled={pending} className="btn-primary">
          {pending && <Loader2 className="h-4 w-4 animate-spin" />}
          Save
        </button>
        <Saved state={state} pending={pending} text="Saved" />
      </div>
    </form>
  );
}

export function ChangePasswordForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(changePassword, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) ref.current?.reset();
  }, [state.ok, state.at]);
  return (
    <form ref={ref} onSubmit={keepValues(action)} className="card space-y-4 p-5">
      <div>
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-brand-600" />
          <h2 className="text-sm font-semibold text-slate-900">Change password</h2>
        </div>
        <p className="mt-1 text-sm text-slate-500">You&apos;ll stay signed in here and be signed out on other devices.</p>
      </div>
      <div>
        <label htmlFor="current" className="label">Current password</label>
        <input id="current" name="current" type="password" autoComplete="current-password" required className="input" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="password" className="label">New password</label>
          <input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required className="input" />
        </div>
        <div>
          <label htmlFor="confirm" className="label">Type it again</label>
          <input id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={8} required className="input" />
        </div>
      </div>
      <div className="flex items-center gap-4">
        <button type="submit" disabled={pending} className="btn-primary">
          {pending && <Loader2 className="h-4 w-4 animate-spin" />}
          Update password
        </button>
        <Saved state={state} pending={pending} text="Password updated" />
      </div>
    </form>
  );
}

export function SchoolForm({
  name,
  tagline,
  timeZone,
  timeZones,
}: {
  name: string;
  tagline: string | null;
  timeZone: string;
  timeZones: string[];
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(updateSchool, {});
  return (
    <form onSubmit={keepValues(action)} className="card space-y-4 p-5">
      <div>
        <div className="flex items-center gap-2">
          <School className="h-4 w-4 text-brand-600" />
          <h2 className="text-sm font-semibold text-slate-900">School</h2>
        </div>
        <p className="mt-1 text-sm text-slate-500">Shown to everyone at your school and in the emails they get.</p>
      </div>
      <div>
        <label htmlFor="schoolName" className="label">School name</label>
        <input id="schoolName" name="schoolName" defaultValue={name} required minLength={3} maxLength={120} className="input" />
      </div>
      <div>
        <label htmlFor="tagline" className="label">
          Tagline <span className="font-normal text-slate-400">(optional)</span>
        </label>
        <input id="tagline" name="tagline" defaultValue={tagline ?? ""} maxLength={140} className="input" placeholder="e.g. Learning together, growing together" />
      </div>
      <div>
        <label htmlFor="timeZone" className="label">Time zone</label>
        <select id="timeZone" name="timeZone" defaultValue={timeZone} required className="input">
          {timeZones.map((z) => (
            <option key={z} value={z}>{z.replace(/_/g, " ")}</option>
          ))}
        </select>
        <p className="mt-1 text-xs text-slate-500">Decides what &quot;today&quot; means for absence reports.</p>
      </div>
      <div className="flex items-center gap-4">
        <button type="submit" disabled={pending} className="btn-primary">
          {pending && <Loader2 className="h-4 w-4 animate-spin" />}
          Save
        </button>
        <Saved state={state} pending={pending} text="Saved" />
      </div>
    </form>
  );
}
