import Link from "next/link";
import { ArrowRight, GraduationCap, TriangleAlert, Users } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { listClassesDetailed, listPeople, studentsWithoutClass } from "@/lib/queries";
import { EditClassButton } from "@/components/admin/edit-dialogs";
import { createClass, deleteClass } from "@/lib/actions";
import { InlineForm } from "@/components/admin/inline-form";
import { ConfirmDelete } from "@/components/admin/confirm-button";
import { MobileReveal } from "@/components/admin/mobile-reveal";

export const metadata = { title: "Classes" };

export default async function ClassesPage() {
  const admin = await requireUser(["ADMIN"]);
  const [classes, people, unassigned] = await Promise.all([
    listClassesDetailed(admin.schoolId), listPeople(admin.schoolId), studentsWithoutClass(admin.schoolId),
  ]);
  const teachers = people.filter((p) => p.role === "TEACHER").map((p) => ({ id: p.id, name: p.name, hint: p.title }));

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Classes</h1>
          <p className="mt-1 text-sm text-slate-500">
            Parents see posts for their children&apos;s classes. Teachers see and post to the classes they teach.
          </p>
        </div>
        <Link href="/admin/students" className="btn-ghost ring-1 ring-slate-200">
          <Users className="h-4 w-4" /> Students
        </Link>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 md:gap-4">
        <MobileReveal label="New class" startOpen={classes.length === 0}>
          <section className="card h-full p-5">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">New class</h2>
            <InlineForm action={createClass} placeholder="e.g. Grade 7A" button="Add class" />
          </section>
        </MobileReveal>
      </div>

      {unassigned.length > 0 && (
        <Link
          href="/admin/students?show=no-class"
          className="mt-4 flex items-center gap-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200 hover:bg-amber-100"
        >
          <TriangleAlert className="h-4 w-4 shrink-0" />
          <span className="flex-1">
            {unassigned.length} {unassigned.length === 1 ? "student has" : "students have"} no class. Their parents don&apos;t see class posts until they get one.
          </span>
          <ArrowRight className="h-4 w-4 shrink-0" />
        </Link>
      )}

      {classes.length === 0 ? (
        <p className="mt-6 rounded-2xl bg-white px-5 py-12 text-center text-sm text-slate-500 ring-1 ring-slate-100">
          No classes yet. Add your first one above.
        </p>
      ) : (
        <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {classes.map((c) => {
            const noParent = c.students.filter((s) => s.parents.length === 0).length;
            return (
              <section key={c.id} className="card flex flex-col p-5">
                <header className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                      <GraduationCap className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="truncate font-semibold text-slate-900">{c.name}</h2>
                      <p className="truncate text-xs text-slate-500">
                        {c.teachers.length ? c.teachers.join(", ") : <span className="text-amber-700">No teacher yet</span>}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0">
                    <EditClassButton cls={c} teachers={teachers} />
                    <ConfirmDelete
                      action={deleteClass.bind(null, c.id)}
                      message={`Delete ${c.name}? Its class posts will be deleted and its students will have no class.`}
                      label={`Delete ${c.name}`}
                    />
                  </div>
                </header>
                <div className="mt-4 flex items-end justify-between gap-3 border-t border-slate-100 pt-4">
                  <p className="text-sm text-slate-600">
                    <span className="text-lg font-semibold text-slate-900">{c.students.length}</span>{" "}
                    {c.students.length === 1 ? "student" : "students"}
                    {noParent > 0 && (
                      <span className="block text-xs text-amber-700">{noParent} without a parent account</span>
                    )}
                  </p>
                  <Link
                    href={`/admin/students?class=${c.id}`}
                    className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline"
                    aria-label={`View students in ${c.name}`}
                  >
                    View students <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
