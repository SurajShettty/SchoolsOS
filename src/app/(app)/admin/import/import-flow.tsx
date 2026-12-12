"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { importCsv, type ImportState } from "@/lib/actions";
import type { ImportKind } from "@/lib/csv-import";
import { keepValues } from "@/lib/keep-values";

const KINDS: { value: ImportKind; label: string; hint: string; template: string; columns: string[] }[] = [
  {
    value: "families",
    label: "Students & parents",
    hint: "One row per student. Siblings can share a parent email. Leave registration_number blank to number new students automatically; when given, it's how existing students are matched.",
    template: "/templates/families.csv",
    columns: ["student_name", "registration_number (optional)", "class", "parent_name", "parent_email", "parent2_name (optional)", "parent2_email (optional)"],
  },
  {
    value: "teachers",
    label: "Teachers",
    hint: "Separate several classes with a semicolon.",
    template: "/templates/teachers.csv",
    columns: ["name", "email", "title (optional)", "classes (optional)"],
  },
];

export function ImportFlow() {
  const [state, action, pending] = useActionState<ImportState, FormData>(importCsv, {});
  const [kind, setKind] = useState<ImportKind>("families");
  const [fileName, setFileName] = useState("");
  const meta = KINDS.find((k) => k.value === kind)!;

  if (state.stage === "done" && state.plan) {
    const p = state.plan;
    return (
      <div className="card mt-6 p-6 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
          <CheckCircle2 className="h-6 w-6" />
        </span>
        <h2 className="mt-4 text-lg font-semibold text-slate-900">Import complete</h2>
        <p className="mt-1 text-sm text-slate-600">
          {p.newAccounts} new {p.newAccounts === 1 ? "account" : "accounts"}
          {p.kind === "families" && `, ${p.newStudents} new students`}
          {p.newClasses.length > 0 && `, ${p.newClasses.length} new classes`}
          {p.errorCount > 0 && `. ${p.errorCount} rows were skipped`}.
        </p>
        {state.invited ? (
          <p className="mt-1 text-sm text-slate-600">Invites are being emailed to {state.invited} people.</p>
        ) : null}
        <div className="mt-6 flex justify-center gap-2">
          <Link href="/admin/people" className="btn-primary">See people</Link>
          <button onClick={() => location.reload()} className="btn-ghost">Import another file</button>
        </div>
      </div>
    );
  }

  if (state.stage === "preview" && state.plan) {
    const p = state.plan;
    const okRows = p.rows.filter((r) => r.status === "ok").length;
    return (
      <div className="mt-6 space-y-5">
        <div className="grid gap-3 sm:grid-cols-4">
          <Stat label="New accounts" value={p.newAccounts} />
          {p.kind === "families" ? (
            <Stat label="New students" value={p.newStudents} />
          ) : (
            <Stat label="Class links" value={p.links} />
          )}
          <Stat label="New classes" value={p.newClasses.length} hint={p.newClasses.join(", ")} />
          <Stat label="Rows with problems" value={p.errorCount} tone={p.errorCount ? "bad" : undefined} />
        </div>

        {p.existingAccounts > 0 && (
          <p className="text-sm text-slate-500">
            {p.existingAccounts} {p.existingAccounts === 1 ? "person already has" : "people already have"} an account; they&apos;ll be linked, not duplicated.
          </p>
        )}

        <div className="card overflow-hidden">
          <div className="max-h-[420px] overflow-auto">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-slate-50 text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Row</th>
                  <th className="px-4 py-2.5 font-medium">Data</th>
                  <th className="px-4 py-2.5 font-medium">What will happen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {p.rows.map((r) => (
                  <tr key={r.line} className={r.status === "error" ? "bg-rose-50/60" : ""}>
                    <td className="px-4 py-2.5 text-xs text-slate-400">{r.line}</td>
                    <td className="max-w-xs truncate px-4 py-2.5 text-slate-700">{r.cells.filter(Boolean).join(" · ")}</td>
                    <td className={`px-4 py-2.5 text-xs ${r.status === "error" ? "font-medium text-rose-700" : "text-slate-500"}`}>
                      {r.status === "error" && <AlertCircle className="mr-1 inline h-3.5 w-3.5" />}
                      {r.note}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <form action={action} className="card flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
          <input type="hidden" name="kind" value={state.kind} />
          <input type="hidden" name="csv" value={state.csv} />
          <input type="hidden" name="confirm" value="1" />
          <label className="flex flex-1 cursor-pointer items-start gap-3">
            <input type="checkbox" name="invite" defaultChecked className="mt-0.5 h-4 w-4 accent-brand-600" />
            <span>
              <span className="block text-sm font-medium text-slate-900">Email invites to new accounts</span>
              <span className="block text-xs text-slate-500">Each person gets a link to set their own password (valid 7 days).</span>
            </span>
          </label>
          <div className="flex gap-2">
            <button type="button" onClick={() => location.reload()} className="btn-ghost">Start over</button>
            <button type="submit" disabled={pending || okRows === 0} className="btn-primary">
              {pending && <Loader2 className="h-4 w-4 animate-spin" />}
              Import {p.errorCount ? "valid rows" : "now"}
            </button>
          </div>
        </form>
        {state.error && <p role="alert" className="text-sm text-rose-600">{state.error}</p>}
      </div>
    );
  }

  return (
    <form onSubmit={keepValues(action)} className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="card space-y-5 p-5">
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
          {KINDS.map((k) => (
            <button
              key={k.value}
              type="button"
              onClick={() => setKind(k.value)}
              className={`rounded-lg py-2 text-sm font-medium transition ${kind === k.value ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}
            >
              {k.label}
            </button>
          ))}
        </div>
        <input type="hidden" name="kind" value={kind} />

        <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 px-6 py-10 text-center transition hover:border-brand-500 hover:bg-brand-50/30">
          <FileSpreadsheet className="h-8 w-8 text-slate-300" />
          <span className="mt-3 text-sm font-medium text-slate-700">{fileName || "Choose a CSV file"}</span>
          <span className="mt-1 text-xs text-slate-400">Export from Excel or Google Sheets as .csv</span>
          <input type="file" name="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => setFileName(e.target.files?.[0]?.name ?? "")} />
        </label>

        <details className="text-sm">
          <summary className="cursor-pointer text-slate-500 hover:text-slate-800">…or paste rows instead</summary>
          <textarea name="csv" rows={6} className="input mt-2 font-mono text-xs" placeholder={meta.columns.map((c) => c.split(" ")[0]).join(",")} />
        </details>

        {state.error && (
          <p role="alert" className="flex gap-2 rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {state.error}
          </p>
        )}

        <button type="submit" disabled={pending} className="btn-primary w-full">
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
          Preview import
        </button>
      </div>

      <aside className="card h-fit p-5">
        <h2 className="text-sm font-semibold text-slate-900">Columns</h2>
        <p className="mt-1 text-xs text-slate-500">{meta.hint}</p>
        <ul className="mt-3 space-y-1.5">
          {meta.columns.map((c) => (
            <li key={c} className="rounded-lg bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-700">{c}</li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-slate-400">Classes that don&apos;t exist yet are created for you.</p>
        <a href={meta.template} download className="btn-ghost mt-4 w-full ring-1 ring-slate-200">
          <Download className="h-4 w-4" /> Download template
        </a>
      </aside>
    </form>
  );
}

function Stat({ label, value, hint, tone }: { label: string; value: number; hint?: string; tone?: "bad" }) {
  return (
    <div className={`card p-4 ${tone === "bad" ? "border-rose-200 bg-rose-50/50" : ""}`} title={hint}>
      <p className={`text-2xl font-semibold ${tone === "bad" ? "text-rose-700" : "text-slate-900"}`}>{value}</p>
      <p className="text-xs text-slate-500">{label}</p>
    </div>
  );
}
