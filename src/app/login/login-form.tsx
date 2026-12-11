"use client";

import { useActionState, useRef } from "react";
import { Loader2 } from "lucide-react";
import { login, type FormState } from "@/lib/actions";

const DEMO = [
  { role: "Admin", email: "admin@greenwood.edu" },
  { role: "Teacher", email: "meera@greenwood.edu" },
  { role: "Parent", email: "parent@greenwood.edu" },
];

export function LoginForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(login, {});
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  return (
    <>
      <form action={action} className="mt-8 space-y-4">
        <div>
          <label htmlFor="email" className="label">Email</label>
          <input ref={emailRef} id="email" name="email" type="email" autoComplete="email" required className="input" placeholder="you@school.edu" />
        </div>
        <div>
          <label htmlFor="password" className="label">Password</label>
          <input ref={passwordRef} id="password" name="password" type="password" autoComplete="current-password" required className="input" />
        </div>
        {state.error && (
          <p role="alert" className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">{state.error}</p>
        )}
        <button type="submit" disabled={pending} className="btn-primary w-full">
          {pending && <Loader2 className="h-4 w-4 animate-spin" />}
          Sign in
        </button>
      </form>

      <div className="mt-10 rounded-2xl border border-dashed border-slate-200 p-4">
        <p className="text-xs font-medium text-slate-500">Demo accounts (password: password123)</p>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {DEMO.map((d) => (
            <button
              key={d.email}
              type="button"
              onClick={() => {
                if (emailRef.current) emailRef.current.value = d.email;
                if (passwordRef.current) passwordRef.current.value = "password123";
              }}
              className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs font-medium text-slate-700 transition hover:border-brand-500 hover:text-brand-700"
            >
              {d.role}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
