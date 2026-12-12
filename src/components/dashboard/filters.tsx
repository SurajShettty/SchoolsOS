"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { Loader2 } from "lucide-react";

/** One row above everything it scopes: the period first, then the class. */
export function DashboardFilters({
  days, ranges, classId, classes, allLabel,
}: {
  days: number;
  ranges: readonly number[];
  classId: number | null;
  classes: { id: number; name: string }[];
  allLabel: string;
}) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const href = (change: Record<string, string | null>) => {
    const q = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(change)) {
      if (v === null) q.delete(k);
      else q.set(k, v);
    }
    const s = q.toString();
    return s ? `${path}?${s}` : path;
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div role="group" aria-label="Period" className="inline-flex rounded-xl bg-white p-1 ring-1 ring-slate-200">
        {ranges.map((r) => (
          <Link
            key={r}
            href={href({ range: r === 30 ? null : String(r) })}
            scroll={false}
            aria-current={r === days ? "true" : undefined}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
              r === days ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            {r} days
          </Link>
        ))}
      </div>
      {classes.length > 1 && (
        <select
          aria-label="Class"
          value={classId ?? ""}
          onChange={(e) => start(() => router.push(href({ class: e.target.value || null }), { scroll: false }))}
          className="input w-auto py-2"
        >
          <option value="">{allLabel}</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
      )}
      {pending && <Loader2 className="h-4 w-4 animate-spin text-slate-400" aria-label="Loading" />}
    </div>
  );
}
