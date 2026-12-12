import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";

/** A whole number as a percentage of another, or null when there's nothing to divide by. */
export const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : null);

/** A headline number. `hero` makes it the page's one large figure. */
export function StatTile({
  label, value, sub, delta, hero, href,
}: {
  label: string;
  value: string;
  sub?: React.ReactNode;
  delta?: React.ReactNode;
  hero?: boolean;
  href?: string;
}) {
  const body = (
    <>
      <p className="text-sm text-slate-500">{label}</p>
      <p className={`mt-1 font-semibold tracking-tight text-slate-900 ${hero ? "text-5xl" : "text-3xl"}`}>{value}</p>
      {sub && <p className="mt-1 text-xs text-slate-500">{sub}</p>}
      {delta && <div className="mt-2 text-xs">{delta}</div>}
    </>
  );
  const cls = `card block min-w-0 p-5 ${hero ? "col-span-2" : ""}`;
  return href ? (
    <a href={href} className={`${cls} transition hover:ring-2 hover:ring-brand-100`}>{body}</a>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/** Change against the previous period. `goodWhenUp`: colour it as good or bad; otherwise neutral. */
export function Delta({ change, unit, period, goodWhenUp }: { change: number | null; unit: string; period: string; goodWhenUp?: boolean }) {
  if (change === null) return <span className="text-slate-400">Nothing to compare with in the previous {period}</span>;
  const Icon = change > 0 ? ArrowUpRight : change < 0 ? ArrowDownRight : Minus;
  const tone =
    change === 0 || goodWhenUp === undefined
      ? "text-slate-500"
      : (change > 0) === goodWhenUp
        ? "text-emerald-700"
        : "text-rose-700";
  const word = change > 0 ? "up" : change < 0 ? "down" : "no change";
  return (
    <span className="text-slate-500">
      <span className={`inline-flex items-center gap-0.5 font-medium whitespace-nowrap ${tone}`}>
        <Icon className="h-3.5 w-3.5" aria-hidden />
        {change === 0 ? "No change" : `${change > 0 ? "+" : "−"}${Math.abs(change)}${unit ? ` ${unit}` : ""}`}
      </span>
      <span className="sr-only"> ({word})</span> vs previous {period}
    </span>
  );
}

/** A thin ratio bar: brand fill on a lighter track of the same hue. */
export function Meter({ value, max, label }: { value: number; max: number; label: string }) {
  const p = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div
      role="meter"
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-label={label}
      className="h-2 w-full overflow-hidden rounded-full bg-brand-100"
    >
      {p > 0 && <div className="h-full rounded-full bg-brand-600" style={{ width: `${Math.max(p, 2)}%` }} />}
    </div>
  );
}

/** The table twin of a chart: every value, readable without hovering. */
export function TableView({ caption, head, rows }: { caption: string; head: string[]; rows: (string | number)[][] }) {
  return (
    <details className="group mt-3">
      <summary className="cursor-pointer text-xs font-medium text-slate-500 hover:text-slate-700">Show as table</summary>
      <div className="mt-2 max-h-64 overflow-auto rounded-lg ring-1 ring-slate-100">
        <table className="w-full text-left text-xs">
          <caption className="sr-only">{caption}</caption>
          <thead className="sticky top-0 bg-slate-50 text-slate-500">
            <tr>
              {head.map((h, i) => (
                <th key={h} scope="col" className={`px-3 py-1.5 font-medium ${i ? "text-right" : ""}`}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50 text-slate-700" style={{ fontVariantNumeric: "tabular-nums" }}>
            {rows.map((r, j) => (
              <tr key={j}>
                {r.map((c, i) => (
                  <td key={i} className={`px-3 py-1.5 ${i ? "text-right" : ""}`}>{c}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

export function Panel({ title, sub, action, children, className = "" }: {
  title: string; sub?: string; action?: React.ReactNode; children: React.ReactNode; className?: string;
}) {
  return (
    <section className={`card min-w-0 p-5 ${className}`} aria-label={title}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold text-slate-900">{title}</h2>
          {sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">{children}</p>;
}
