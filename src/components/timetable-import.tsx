"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { importTimetable, type TimetableImportState } from "@/lib/timetable-actions";
import { keepValues } from "@/lib/keep-values";
import { NOTICE_DELAY_MINUTES } from "@/lib/timetable-meta";

const COLUMNS = [
  ["class", "As named in SchoolsOS, e.g. Grade 5A"],
  ["day", "Monday, Mon, Mon-Fri, or Tue; Thu"],
  ["start", "8:30, 08:30 or 8:30 AM"],
  ["end", "9:15, 09:15 or 9:15 AM"],
  ["subject", "Maths, or Break, Lunch…"],
  ["teacher (optional)", "Their name or email"],
  ["room (optional)", "e.g. Science lab"],
] as const;

/** Upload → preview (every row checked) → import, all or nothing. */
export function TimetableImport() {
  const [state, action, pending] = useActionState<TimetableImportState, FormData>(importTimetable, {});
  const [fileName, setFileName] = useState("");
  const [mode, setMode] = useState<"replace" | "add">("replace");

  if (state.stage === "done" && state.plan) {
    const p = state.plan;
    return (
      <div className="card mt-6 p-6 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
          <CheckCircle2 className="h-6 w-6" aria-hidden />
        </span>
        <h2 className="mt-4 text-lg font-semibold text-slate-900">Timetable imported</h2>
        <p role="status" className="mt-1 text-sm text-slate-600">
          {p.periods} {p.periods === 1 ? "period" : "periods"} for {p.classes.map((c) => c.name).join(", ")}.
        </p>
        <p className="mt-1 text-sm text-slate-500">
          Teachers and parents of {p.classes.length === 1 ? "this class" : "these classes"} get one message about it in about {NOTICE_DELAY_MINUTES} minutes.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Link href={`/timetable?class=${p.classes[0]!.id}`} className="btn-primary">See the timetable</Link>
          <button type="button" onClick={() => location.reload()} className="btn-ghost">Import another file</button>
        </div>
      </div>
    );
  }

  if (state.stage === "preview" && state.plan) {
    const p = state.plan;
    const blocked = p.errorCount > 0 || p.periods === 0;
    return (
      <div className="mt-6 space-y-5">
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat label={p.periods === 1 ? "Period" : "Periods"} value={p.periods} />
          <Stat label={p.classes.length === 1 ? "Class" : "Classes"} value={p.classes.length} />
          <Stat label="Rows with problems" value={p.errorCount} tone={p.errorCount ? "bad" : undefined} />
        </div>

        {p.errorCount > 0 ? (
          <p role="alert" className="flex gap-2 rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            {p.errorCount === 1 ? "One row needs fixing" : `${p.errorCount} rows need fixing`} before anything is imported. Fix {p.errorCount === 1 ? "it" : "them"} in your spreadsheet and upload it again.
          </p>
        ) : (
          <ul className="space-y-1 text-sm text-slate-600">
            {p.classes.map((c) => (
              <li key={c.id}>
                <span className="font-medium text-slate-900">{c.name}</span>: {c.periods} {c.periods === 1 ? "period" : "periods"}
                {p.mode === "replace"
                  ? c.replacing > 0 ? `, replacing the ${c.replacing} there now` : ", a new timetable"
                  : ", added to the timetable there now"}
              </li>
            ))}
          </ul>
        )}

        <div className="card overflow-hidden">
          <div className="max-h-[420px] overflow-auto">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-slate-50 text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Row</th>
                  <th className="px-4 py-2.5 font-medium">What will be added</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {[...p.rows].sort((a, b) => (a.status === b.status ? a.line - b.line : a.status === "error" ? -1 : 1)).map((r) => (
                  <tr key={r.line} className={r.status === "error" ? "bg-rose-50/60" : ""}>
                    <td className="px-4 py-2.5 align-top text-xs text-slate-500">{r.line}</td>
                    <td className={`px-4 py-2.5 ${r.status === "error" ? "text-rose-700" : "text-slate-700"}`}>
                      {r.status === "error" ? (
                        <>
                          <span className="block text-xs text-slate-500">{r.cells.filter(Boolean).join(" · ")}</span>
                          <span className="font-medium"><AlertCircle className="mr-1 inline h-3.5 w-3.5" aria-hidden />{r.note}</span>
                        </>
                      ) : r.note}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <form action={action} className="card flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-end">
          <input type="hidden" name="mode" value={state.mode} />
          <input type="hidden" name="csv" value={state.csv} />
          <input type="hidden" name="confirm" value="1" />
          {state.error && !p.errorCount && <p role="alert" className="text-sm text-rose-700 sm:mr-auto">{state.error}</p>}
          <button type="button" onClick={() => location.reload()} className="btn-ghost">Start over</button>
          <button type="submit" disabled={pending || blocked} className="btn-primary">
            {pending && <Loader2 className="h-4 w-4 animate-spin" />}
            {p.mode === "replace" ? "Replace and import" : "Import"} {p.periods} {p.periods === 1 ? "period" : "periods"}
          </button>
        </form>
      </div>
    );
  }

  return (
    <form onSubmit={keepValues(action)} className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="card space-y-5 p-5">
        <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 px-6 py-10 text-center transition hover:border-brand-500 hover:bg-brand-50/30">
          <FileSpreadsheet className="h-8 w-8 text-slate-300" aria-hidden />
          <span className="mt-3 text-sm font-medium text-slate-700">{fileName || "Choose a CSV file"}</span>
          <span className="mt-1 text-xs text-slate-500">In Excel or Google Sheets: File → Download / Save as → CSV</span>
          <input type="file" name="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => setFileName(e.target.files?.[0]?.name ?? "")} />
        </label>

        <details className="text-sm">
          <summary className="cursor-pointer text-slate-500 hover:text-slate-800">…or paste rows instead</summary>
          <label htmlFor="tt-csv" className="sr-only">Rows to import</label>
          <textarea id="tt-csv" name="csv" rows={7} className="input mt-2 font-mono text-xs" placeholder={"class,day,start,end,subject,teacher,room\nGrade 5A,Mon-Fri,8:30 AM,9:15 AM,English,Meera Iyer,Room 5A"} />
        </details>

        <fieldset>
          <legend className="label">For each class in the file</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {([
              ["replace", "Replace its timetable", "The file becomes the class's whole week. Best for a new term."],
              ["add", "Add to its timetable", "Keep what's there and add these periods. Overlaps are refused."],
            ] as const).map(([value, label, hint]) => (
              <label key={value} className={`flex cursor-pointer gap-3 rounded-xl p-3 ring-1 transition ${mode === value ? "bg-brand-50 ring-brand-500" : "ring-slate-200 hover:bg-slate-50"}`}>
                <input type="radio" name="mode" value={value} checked={mode === value} onChange={() => setMode(value)} className="mt-0.5 h-4 w-4 accent-brand-600" />
                <span>
                  <span className="block text-sm font-medium text-slate-900">{label}</span>
                  <span className="block text-xs text-slate-500">{hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        {state.error && (
          <p role="alert" className="flex gap-2 rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {state.error}
          </p>
        )}

        <button type="submit" disabled={pending} className="btn-primary w-full">
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" aria-hidden />}
          Preview import
        </button>
      </div>

      <aside className="card h-fit p-5">
        <h2 className="text-sm font-semibold text-slate-900">Columns</h2>
        <p className="mt-1 text-xs text-slate-500">One row per period. A row can cover several days, like Mon-Fri.</p>
        <ul className="mt-3 space-y-1.5">
          {COLUMNS.map(([name, hint]) => (
            <li key={name} className="rounded-lg bg-slate-50 px-2.5 py-1.5">
              <span className="block font-mono text-xs text-slate-700">{name}</span>
              <span className="block text-xs text-slate-500">{hint}</span>
            </li>
          ))}
        </ul>
        <a href="/templates/timetable.csv" download className="btn-ghost mt-4 w-full ring-1 ring-slate-200">
          <Download className="h-4 w-4" aria-hidden /> Download template
        </a>
      </aside>
    </form>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "bad" }) {
  return (
    <div className={`card p-4 ${tone === "bad" ? "border-rose-200 bg-rose-50/50" : ""}`}>
      <p className={`text-2xl font-semibold ${tone === "bad" ? "text-rose-700" : "text-slate-900"}`}>{value}</p>
      <p className="text-xs text-slate-500">{label}</p>
    </div>
  );
}
