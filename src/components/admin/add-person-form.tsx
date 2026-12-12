"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Loader2, UserPlus, CheckCircle2 } from "lucide-react";
import { createPerson, type FormState } from "@/lib/actions";
import type { ClassRow } from "@/lib/queries";
import { keepValues } from "@/lib/keep-values";

type Student = { id: number; name: string; className: string | null };

export function AddPersonForm({ classes, students }: { classes: ClassRow[]; students: Student[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(createPerson, {});
  const [role, setRole] = useState<"TEACHER" | "PARENT" | "ADMIN">("TEACHER");
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state.ok, state.at]);

  return (
    <form ref={formRef} onSubmit={keepValues(action)} className="card space-y-4 p-5">
      <div className="flex items-center gap-2">
        <UserPlus className="h-4 w-4 text-brand-600" />
        <h2 className="text-sm font-semibold text-slate-900">Add a person</h2>
      </div>

      <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
        {(["TEACHER", "PARENT", "ADMIN"] as const).map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setRole(r)}
            className={`rounded-lg py-1.5 text-xs font-medium transition ${
              role === r ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
            }`}
          >
            {r[0] + r.slice(1).toLowerCase()}
          </button>
        ))}
      </div>
      <input type="hidden" name="role" value={role} />

      <div>
        <label className="label" htmlFor="p-name">Full name</label>
        <input id="p-name" name="name" required className="input" />
      </div>
      <div>
        <label className="label" htmlFor="p-email">Email (used to sign in)</label>
        <input id="p-email" name="email" type="email" required className="input" />
      </div>
      {role !== "PARENT" && (
        <div>
          <label className="label" htmlFor="p-title">Title</label>
          <input
            id="p-title"
            name="title"
            className="input"
            placeholder={role === "TEACHER" ? "e.g. Maths, Grade 6" : "e.g. Vice Principal"}
          />
        </div>
      )}
      <div>
        <label className="label" htmlFor="p-password">Temporary password (optional)</label>
        <input id="p-password" name="password" type="text" minLength={8} className="input" placeholder="Leave blank to email an invite" />
        <p className="mt-1.5 text-xs text-slate-400">
          Blank: we email them a link to set their own password. Filled in: share it yourself; they must change it when they first sign in.
        </p>
      </div>

      {role === "TEACHER" && classes.length > 0 && (
        <fieldset>
          <legend className="label">Classes they teach</legend>
          <div className="flex flex-wrap gap-2">
            {classes.map((c) => (
              <label key={c.id} className="cursor-pointer">
                <input type="checkbox" name="classIds" value={c.id} className="peer sr-only" />
                <span className="inline-block rounded-full px-3 py-1 text-xs font-medium text-slate-600 ring-1 ring-slate-200 ring-inset peer-checked:bg-brand-600 peer-checked:text-white peer-checked:ring-brand-600 peer-focus-visible:ring-2 peer-focus-visible:ring-brand-500">
                  {c.name}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {role === "PARENT" && (
        <fieldset>
          <legend className="label">Their children</legend>
          {students.length === 0 ? (
            <p className="text-xs text-slate-500">Add students under Students first.</p>
          ) : (
            <div className="max-h-48 space-y-1 overflow-y-auto rounded-xl border border-slate-200 p-2">
              {students.map((s) => (
                <label key={s.id} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50">
                  <input type="checkbox" name="studentIds" value={s.id} className="h-4 w-4 rounded border-slate-300 accent-brand-600" />
                  <span className="flex-1 text-slate-800">{s.name}</span>
                  <span className="text-xs text-slate-400">{s.className}</span>
                </label>
              ))}
            </div>
          )}
        </fieldset>
      )}

      {state.error && <p role="alert" className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">{state.error}</p>}
      {state.ok && !pending && (
        <p className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {state.invited ? "Account created and invite emailed." : "Account created. Share the email and temporary password with them."}
        </p>
      )}

      <button type="submit" disabled={pending} className="btn-primary w-full">
        {pending && <Loader2 className="h-4 w-4 animate-spin" />}
        Create account
      </button>
    </form>
  );
}
