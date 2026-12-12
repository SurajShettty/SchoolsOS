import Link from "next/link";
import { FileSpreadsheet, School } from "lucide-react";
import type { CurrentUser } from "@/lib/auth";
import { classesForUser, listClasses, listPeople, searchStudents, STUDENT_PAGE_SIZE, type StudentFilter } from "@/lib/queries";
import { deleteStudent } from "@/lib/actions";
import { Avatar } from "@/components/avatar";
import { ConfirmDelete } from "@/components/admin/confirm-button";
import { EditStudentButton } from "@/components/admin/edit-dialogs";
import { MobileReveal } from "@/components/admin/mobile-reveal";
import { NewStudentForm } from "@/components/admin/new-student-form";
import { StudentFilters } from "@/components/admin/student-filters";
import { MessageParentButton } from "./message-parent-button";

type Counts = { all: number; noParent: number; noClass: number };
const SHOW: { key: StudentFilter["show"]; label: string; count: (c: Counts) => number; adminOnly?: boolean }[] = [
  { key: "all", label: "All students", count: (c) => c.all },
  { key: "no-parent", label: "No parent account", count: (c) => c.noParent },
  // A teacher's students always have a class (theirs).
  { key: "no-class", label: "No class", count: (c) => c.noClass, adminOnly: true },
];

/**
 * The student list. Admins (`manage`) see the whole school and can add, edit and remove students.
 * Teachers see their own classes only, read-only, with a button to message each parent.
 */
export async function StudentDirectory({
  user, searchParams, manage, basePath,
}: {
  user: CurrentUser;
  searchParams: Record<string, string | string[] | undefined>;
  manage: boolean;
  basePath: string;
}) {
  const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
  const [classes, people] = await Promise.all([
    manage ? listClasses(user.schoolId) : classesForUser(user),
    manage ? listPeople(user.schoolId) : Promise.resolve([]),
  ]);
  const tabs = SHOW.filter((s) => manage || !s.adminOnly);
  const classId = classes.find((c) => String(c.id) === one(searchParams.class))?.id ?? null;
  const show = tabs.find((s) => s.key === one(searchParams.show))?.key ?? "all";
  const q = one(searchParams.q).trim().slice(0, 80);
  const { counts, total, students } = await searchStudents(
    user.schoolId, { q, classId, show }, manage ? null : classes.map((c) => c.id),
  );

  const parents = people.filter((p) => p.role === "PARENT").map((p) => ({ id: p.id, name: p.name, hint: p.email }));
  const classOptions = classes.map((c) => ({ id: c.id, name: c.name }));
  const href = (change: Record<string, string | null>) => {
    const next = new URLSearchParams();
    const cur = { q: q || null, class: classId ? String(classId) : null, show: show === "all" ? null : show, ...change };
    for (const [k, v] of Object.entries(cur)) if (v) next.set(k, v);
    const s = next.toString();
    return s ? `${basePath}?${s}` : basePath;
  };
  const filtered = q || classId || show !== "all";
  const cols = manage
    ? "md:grid-cols-[minmax(0,2fr)_7rem_minmax(0,1fr)_minmax(0,2fr)_4.5rem]"
    : "md:grid-cols-[minmax(0,2fr)_7rem_minmax(0,1fr)_minmax(0,3fr)]";

  if (!manage && classes.length === 0) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-10">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Students</h1>
        <p className="mt-6 rounded-2xl bg-white px-5 py-12 text-center text-sm text-slate-500 ring-1 ring-slate-100">
          You aren&apos;t teaching any classes yet. Once an admin adds you to a class, its students show here.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Students</h1>
          <p className="mt-1 text-sm text-slate-500">
            {manage
              ? "Each student belongs to a class; their parents see that class's posts."
              : `The students in ${classes.length === 1 ? classes[0]!.name : "your classes"}. Tap a parent to message them about their child. Only admins can change these details.`}
          </p>
        </div>
        {manage && (
          <div className="flex gap-2">
            <Link href="/admin/classes" className="btn-ghost ring-1 ring-slate-200">
              <School className="h-4 w-4" /> Classes
            </Link>
            <Link href="/admin/import" className="btn-ghost ring-1 ring-slate-200">
              <FileSpreadsheet className="h-4 w-4" /> Import CSV
            </Link>
          </div>
        )}
      </div>

      {manage && (
        <div className="mt-6 grid grid-cols-2 gap-3 md:gap-4">
          <MobileReveal label="Add student" startOpen={counts.all === 0 && classes.length > 0}>
            <section className="card h-full p-5">
              <h2 className="mb-3 text-sm font-semibold text-slate-900">Add a student</h2>
              {classes.length === 0 ? (
                <p className="text-sm text-slate-500">
                  <Link href="/admin/classes" className="font-medium text-brand-700 hover:underline">Create a class</Link> first.
                </p>
              ) : (
                <NewStudentForm classes={classOptions} />
              )}
            </section>
          </MobileReveal>
          <section className="card col-span-2 hidden p-5 text-sm text-slate-600 md:col-span-1 md:block">
            <h2 className="mb-2 text-sm font-semibold text-slate-900">Linking parents</h2>
            <p>
              Use the pencil on a student to change their class, registration number or parents. Parents can also be linked
              from <Link href="/admin/people?role=PARENT" className="font-medium text-brand-700 hover:underline">People</Link>, or
              all at once with a <Link href="/admin/import" className="font-medium text-brand-700 hover:underline">CSV import</Link>.
            </p>
          </section>
        </div>
      )}

      <section className="card mt-6" aria-label="Student list">
        <div className="space-y-3 border-b border-slate-100 p-4 sm:p-5">
          <nav aria-label="Show" className="flex flex-wrap gap-1">
            {tabs.map((s) => {
              const n = s.count(counts);
              const on = s.key === show;
              return (
                <Link
                  key={s.key}
                  href={href({ show: s.key === "all" ? null : s.key })}
                  scroll={false}
                  aria-current={on ? "page" : undefined}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap transition ${
                    on ? "bg-brand-50 text-brand-700" : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {s.label}
                  <span
                    className={`rounded-full px-1.5 text-xs ${
                      s.key !== "all" && n > 0 ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    {n}
                  </span>
                </Link>
              );
            })}
          </nav>
          <StudentFilters classes={classes.length > 1 ? classOptions : []} />
        </div>

        {students.length === 0 ? (
          <div className="px-5 py-12 text-center text-sm text-slate-500">
            {counts.all === 0 ? (
              manage ? "No students yet. Add one above, or import a CSV." : "No students in your classes yet."
            ) : (
              <>
                No students match.{" "}
                <Link href={basePath} className="font-medium text-brand-700 hover:underline">Clear filters</Link>
              </>
            )}
          </div>
        ) : (
          <>
            <div className={`hidden gap-4 border-b border-slate-100 px-5 py-2 text-xs font-medium text-slate-500 md:grid ${cols}`}>
              <span>Student</span>
              <span>Reg. no.</span>
              <span>Class</span>
              <span>{manage ? "Parents" : "Parents (tap to message)"}</span>
              {manage && <span className="sr-only">Actions</span>}
            </div>
            <ul className="divide-y divide-slate-100">
              {students.map((s) => {
                const parentCell = s.parents.length ? (
                  manage ? (
                    <span className="text-slate-700">{s.parents.join(", ")}</span>
                  ) : (
                    <span className="flex flex-wrap gap-1.5">
                      {s.parentAccounts.map((p) => (
                        <MessageParentButton key={p.id} studentId={s.id} parentId={p.id} parentName={p.name} studentName={s.name} />
                      ))}
                    </span>
                  )
                ) : (
                  <span className="text-amber-700">No parent account</span>
                );
                return (
                  <li
                    key={s.id}
                    className={`grid items-center gap-x-4 gap-y-1 px-4 py-3 sm:px-5 ${manage ? "grid-cols-[minmax(0,1fr)_auto]" : "grid-cols-1"} ${cols}`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar name={s.name} size="sm" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-800">{s.name}</p>
                        {/* Phones: the other columns, in short lines */}
                        <p className="truncate text-xs text-slate-500 md:hidden">
                          <span className="font-mono">#{s.registrationNumber}</span> · {s.className ?? <span className="text-amber-700">No class</span>}
                        </p>
                        {manage && (
                          <p className="truncate text-xs text-slate-500 md:hidden">
                            {s.parents.length ? s.parents.join(", ") : <span className="text-amber-700">No parent account</span>}
                          </p>
                        )}
                      </div>
                    </div>
                    <span className="hidden truncate font-mono text-sm text-slate-600 md:block">{s.registrationNumber}</span>
                    <span className="hidden truncate text-sm md:block">
                      {s.className && s.classId ? (
                        <Link href={href({ class: String(s.classId) })} scroll={false} className="text-slate-700 hover:text-brand-700">{s.className}</Link>
                      ) : (
                        <span className="text-amber-700">No class</span>
                      )}
                    </span>
                    {/* Teachers: the message buttons sit under the name on phones */}
                    <span className={`text-sm ${manage ? "hidden truncate md:block" : "pl-11 text-xs md:pl-0 md:text-sm"}`}>{parentCell}</span>
                    {manage && (
                      <div className="flex justify-end">
                        <EditStudentButton student={s} classes={classOptions} parents={parents} />
                        <ConfirmDelete action={deleteStudent.bind(null, s.id)} message={`Remove ${s.name} from the school?`} label={`Remove ${s.name}`} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
              {total > students.length
                ? `Showing the first ${STUDENT_PAGE_SIZE} of ${total.toLocaleString()} students. Search or filter to find others.`
                : filtered
                  ? `${total} of ${counts.all} students`
                  : `${total} ${total === 1 ? "student" : "students"}`}
            </p>
          </>
        )}
      </section>
    </div>
  );
}
