"use client";

import { useActionState, useEffect, useRef } from "react";
import { Loader2, Plus } from "lucide-react";
import type { FormState } from "@/lib/actions";
import { keepValues } from "@/lib/keep-values";

/** One-line "add" form used on the classes page. */
export function InlineForm({
  action,
  placeholder,
  button,
  children,
}: {
  action: (s: FormState, fd: FormData) => Promise<FormState>;
  placeholder: string;
  button: string;
  children?: React.ReactNode;
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(action, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) ref.current?.reset();
  }, [state.ok, state.at]);

  return (
    <form ref={ref} onSubmit={keepValues(formAction)}>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input name="name" required placeholder={placeholder} className="input flex-1" />
        {children}
        <button type="submit" disabled={pending} className="btn-primary shrink-0">
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          {button}
        </button>
      </div>
      {state.error && <p className="mt-2 text-sm text-rose-600">{state.error}</p>}
    </form>
  );
}
