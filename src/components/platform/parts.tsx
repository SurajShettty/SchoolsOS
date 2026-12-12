import { AlertTriangle, CheckCircle2, Moon, Wrench } from "lucide-react";
import { QUIET_DAYS, SCHOOL_SORTS, setupSteps, type SchoolRow, type SchoolSort } from "@/lib/platform";

/** "today", "yesterday", "5 days ago", or a date for anything older than a month. */
export function ago(iso: string | null, asOf: string, never = "Never") {
  if (!iso) return never;
  const days = Math.floor((new Date(asOf).getTime() - new Date(iso).getTime()) / 864e5);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 31) return `${days} days ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export const fullDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export type SchoolStatus = "setup" | "quiet" | "email" | "active";

/** The one thing to know about a school at a glance, most urgent first. */
export function schoolStatus(r: SchoolRow, asOf: string): SchoolStatus {
  if (setupSteps(r).some((s) => !s.done)) return "setup";
  const quietSince = new Date(asOf).getTime() - QUIET_DAYS * 864e5;
  if (!r.lastActive || new Date(r.lastActive).getTime() <= quietSince) return "quiet";
  if (r.emailsFailed > 0) return "email";
  return "active";
}

const STATUS = {
  setup: { label: "Setting up", icon: Wrench, cls: "bg-amber-50 text-amber-800 ring-amber-200" },
  quiet: { label: `Quiet ${QUIET_DAYS}+ days`, icon: Moon, cls: "bg-slate-100 text-slate-700 ring-slate-200" },
  email: { label: "Email failures", icon: AlertTriangle, cls: "bg-rose-50 text-rose-800 ring-rose-200" },
  active: { label: "Active", icon: CheckCircle2, cls: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
} as const;

export function StatusBadge({ status }: { status: SchoolStatus }) {
  const s = STATUS[status];
  const Icon = s.icon;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset ${s.cls}`}>
      <Icon className="h-3 w-3" aria-hidden />
      {s.label}
    </span>
  );
}

/** Search and sort for the schools table. A plain GET form: works before scripts load. */
export function SchoolFilters({ q, sort, days }: { q: string; sort: SchoolSort; days: number }) {
  return (
    <form method="get" role="search" aria-label="Schools" className="flex flex-wrap items-center gap-2">
      {days !== 30 && <input type="hidden" name="range" value={days} />}
      <input
        type="search"
        name="q"
        defaultValue={q}
        placeholder="Search schools"
        aria-label="Search schools by name"
        className="input w-full py-2 sm:w-56"
      />
      <select name="sort" defaultValue={sort} aria-label="Sort schools" className="input w-auto py-2">
        {Object.entries(SCHOOL_SORTS).map(([k, label]) => (
          <option key={k} value={k}>{label}</option>
        ))}
      </select>
      <button type="submit" className="btn-ghost py-2">Apply</button>
    </form>
  );
}
