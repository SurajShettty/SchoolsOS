"use client";

import { useTransition } from "react";
import { Trash2 } from "lucide-react";

/** Small icon button that confirms, then runs a server action. */
export function ConfirmDelete({
  action,
  message,
  label,
}: {
  action: () => Promise<void>;
  message: string;
  label: string;
}) {
  const [pending, start] = useTransition();
  return (
    <button
      onClick={() => {
        if (confirm(message)) start(() => action());
      }}
      disabled={pending}
      className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
      aria-label={label}
      title={label}
    >
      <Trash2 className="h-4 w-4" />
    </button>
  );
}
