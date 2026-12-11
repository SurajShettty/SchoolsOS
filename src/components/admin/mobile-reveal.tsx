"use client";

import { useState } from "react";
import { Plus } from "lucide-react";

/**
 * Phones: a compact "+ label" button that opens its form in place, so the list below is the
 * first thing you see. Wider screens always show the form. Use inside a 2-column grid.
 */
export function MobileReveal({ label, startOpen = false, children }: { label: string; startOpen?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(startOpen);
  return (
    <div className={open ? "col-span-2 md:col-span-1" : "md:col-span-1"}>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-expanded={false}
          className="btn w-full whitespace-nowrap bg-white px-3 text-brand-700 ring-1 ring-slate-200 hover:ring-brand-300 md:hidden"
        >
          <Plus className="h-4 w-4" /> {label}
        </button>
      )}
      <div className={open ? "h-full" : "hidden h-full md:block"}>{children}</div>
    </div>
  );
}
