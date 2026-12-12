"use client";

import { useActionState, useEffect, useRef } from "react";
import { Loader2, Plus } from "lucide-react";
import { createStudent, type FormState } from "@/lib/actions";
import { keepValues } from "@/lib/keep-values";
import { REG_NO_MAX } from "@/lib/student-meta";

/** Add a student: name, then class and registration number (blank gets the next number). */
export function NewStudentForm({ classes }: { classes: { id: number; name: string }[] }) {
  const [state, run, pending] = useActionState<FormState, FormData>(createStudent, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) ref.current?.reset();
  }, [state.ok, state.at]);

  return (
    <form ref={ref} onSubmit={keepValues(run)} className="space-y-2">
      <input name="name" required maxLength={80} placeholder="Student's full name" aria-label="Student's full name" className="input" />
      <div className="flex flex-col gap-2 sm:flex-row">
        <select name="classId" required className="input sm:flex-1" aria-label="Class" defaultValue="">
          <option value="" disabled>Class…</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <input
          name="registrationNumber"
          maxLength={REG_NO_MAX}
          placeholder="Reg. no. (auto)"
          aria-label="Registration number (leave blank to assign the next one)"
          title="Leave blank to assign the next number"
          className="input sm:w-36"
        />
        <button type="submit" disabled={pending} className="btn-primary shrink-0">
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          Add
        </button>
      </div>
      {state.error && <p className="text-sm text-rose-600">{state.error}</p>}
    </form>
  );
}
