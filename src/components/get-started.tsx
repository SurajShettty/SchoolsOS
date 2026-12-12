import Link from "next/link";
import { ArrowRight, Check, Rocket } from "lucide-react";
import type { SetupProgress } from "@/lib/queries";

type Step = { title: string; hint: string; done: boolean; href?: string; action?: string; extra?: { href: string; label: string } };

/** Admins of a new school: the few things to do before the feed is useful. Hidden once they're all done. */
export function GetStarted({ progress: p, schoolName, welcome }: { progress: SetupProgress; schoolName: string; welcome: boolean }) {
  const steps: Step[] = [
    { title: "Add your classes", hint: "Parents see posts for their children's classes.", done: p.classes > 0, href: "/admin/classes", action: "Add classes" },
    { title: "Add students to their classes", hint: "Then you can link each student to their parents.", done: p.students > 0, href: "/admin/students", action: "Add students" },
    {
      title: "Invite teachers and parents",
      hint: "Each person gets an email to set their password.",
      done: p.teachers > 0 && p.parents > 0,
      href: "/admin/people",
      action: "Add people",
      extra: { href: "/admin/import", label: "Import a spreadsheet" },
    },
    { title: "Share your first post", hint: "Use the box below: an announcement, an event or a photo.", done: p.posts > 0 },
  ];
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;
  const next = steps.findIndex((s) => !s.done);

  return (
    <section aria-labelledby="get-started" className="card overflow-hidden">
      <div className="flex items-start gap-3 border-b border-slate-100 bg-brand-50/60 p-5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white">
          <Rocket className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="get-started" className="font-semibold text-slate-900">
            {welcome ? `${schoolName} is ready 🎉` : `Finish setting up ${schoolName}`}
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            {welcome ? "Only you can see it for now. Here's how to bring everyone in." : "A few steps left before families can join."}
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-white px-2.5 py-1 text-xs font-medium text-slate-600 ring-1 ring-slate-200">
          {done} of {steps.length} done
        </span>
      </div>
      <ol className="divide-y divide-slate-100">
        {steps.map((s, i) => (
          <li key={s.title} className="flex items-center gap-3 px-5 py-3.5">
            <span
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                s.done ? "bg-emerald-500 text-white" : i === next ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-500"
              }`}
            >
              {s.done ? <Check className="h-3.5 w-3.5" aria-label="Done" /> : i + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className={`text-sm font-medium ${s.done ? "text-slate-400 line-through" : "text-slate-900"}`}>{s.title}</p>
              {!s.done && <p className="text-xs text-slate-500">{s.hint}</p>}
            </div>
            {!s.done && s.href && (
              <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3">
                {s.extra && (
                  <Link href={s.extra.href} className="text-xs font-medium text-slate-500 hover:text-slate-800">{s.extra.label}</Link>
                )}
                <Link
                  href={s.href}
                  className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    i === next ? "bg-brand-600 text-white hover:bg-brand-700" : "text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50"
                  }`}
                >
                  {s.action} <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
