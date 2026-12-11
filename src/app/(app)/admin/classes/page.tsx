import { GraduationCap } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { listClasses, listClassesDetailed } from "@/lib/queries";
import { createClass, createStudent, deleteClass, deleteStudent } from "@/lib/actions";
import { InlineForm } from "@/components/admin/inline-form";
import { ConfirmDelete } from "@/components/admin/confirm-button";
import { Avatar } from "@/components/avatar";
import { MobileReveal } from "@/components/admin/mobile-reveal";

export default async function ClassesPage() {
  const admin = await requireUser(["ADMIN"]);
  const [classes, options] = await Promise.all([listClassesDetailed(admin.schoolId), listClasses(admin.schoolId)]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-10">
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Classes & students</h1>
      <p className="mt-1 text-sm text-slate-500">
        Parents see posts for their children&apos;s classes. Teachers see and post to the classes they teach.
      </p>

      <div className="mt-6 grid grid-cols-2 gap-3 md:gap-4">
        <MobileReveal label="New class" startOpen={classes.length === 0}>
        <section className="card h-full p-5">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">New class</h2>
          <InlineForm action={createClass} placeholder="e.g. Grade 7A" button="Add class" />
        </section>
        </MobileReveal>
        <MobileReveal label="New student">
        <section className="card h-full p-5">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">New student</h2>
          {options.length === 0 ? (
            <p className="text-sm text-slate-500">Create a class first.</p>
          ) : (
            <InlineForm action={createStudent} placeholder="Student's full name" button="Add">
              <select name="classId" required className="input sm:w-36" aria-label="Class" defaultValue="">
                <option value="" disabled>Class…</option>
                {options.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </InlineForm>
          )}
        </section>
        </MobileReveal>
      </div>

      <div className="mt-6 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {classes.map((c) => (
          <section key={c.id} className="card flex flex-col">
            <header className="flex items-start justify-between gap-2 border-b border-slate-100 p-5">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                  <GraduationCap className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="font-semibold text-slate-900">{c.name}</h2>
                  <p className="text-xs text-slate-500">
                    {c.students.length} {c.students.length === 1 ? "student" : "students"}
                    {c.teachers.length > 0 && ` · ${c.teachers.join(", ")}`}
                  </p>
                </div>
              </div>
              <ConfirmDelete
                action={deleteClass.bind(null, c.id)}
                message={`Delete ${c.name}? Its class posts will be deleted and its students will have no class.`}
                label={`Delete ${c.name}`}
              />
            </header>
            {c.students.length === 0 ? (
              <p className="p-5 text-sm text-slate-400">No students yet.</p>
            ) : (
              <ul className="divide-y divide-slate-50 p-2">
                {c.students.map((s) => (
                  <li key={s.id} className="group flex items-center gap-3 rounded-lg px-3 py-2">
                    <Avatar name={s.name} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-800">{s.name}</p>
                      <p className="truncate text-xs text-slate-400">
                        {s.parents.length ? `Parent: ${s.parents.join(", ")}` : "No parent linked"}
                      </p>
                    </div>
                    <div className="opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
                      <ConfirmDelete
                        action={deleteStudent.bind(null, s.id)}
                        message={`Remove ${s.name} from the school?`}
                        label={`Remove ${s.name}`}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
