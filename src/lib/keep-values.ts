"use client";

import { startTransition, type FormEvent } from "react";

/**
 * Submit a form to an action without React 19's automatic form reset, so what the user typed
 * survives a validation error. Forms that should clear on success reset themselves explicitly.
 */
export function keepValues(action: (fd: FormData) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    startTransition(() => action(fd));
  };
}
