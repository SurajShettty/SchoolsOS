import Link from "next/link";
import { requireUser, type Role } from "@/lib/auth";
import { listClasses, listPeople, listStudents } from "@/lib/queries";
import { deletePerson } from "@/lib/actions";
import { Avatar } from "@/components/avatar";
import { RoleBadge } from "@/components/badges";
import { AddPersonForm } from "@/components/admin/add-person-form";
import { ConfirmDelete } from "@/components/admin/confirm-button";
import { ResetPasswordButton } from "@/components/admin/reset-password-button";
import { EditPersonButton } from "@/components/admin/edit-dialogs";
import { Activity, Upload, UserPlus } from "lucide-react";
import { ScrollRow } from "@/components/scroll-row";

const FILTERS: { label: string; role?: Role }[] = [
  { label: "Everyone" },
  { label: "Teachers", role: "TEACHER" },
  { label: "Parents", role: "PARENT" },
  { label: "Admins", role: "ADMIN" },
];

export default async function PeoplePage({ searchParams }: PageProps<"/admin/people">) {
  const admin = await requireUser(["ADMIN"]);
  const sp = await searchParams;
  const role = FILTERS.find((f) => f.role === sp.role)?.role;
  const [everyone, classes, students] = await Promise.all([
    listPeople(admin.schoolId),
    listClasses(admin.schoolId),
    listStudents(admin.schoolId),
  ]);
  const people = role ? everyone.filter((p) => p.role === role) : everyone;
  const classOptions = classes.map((c) => ({ id: c.id, name: c.name }));
  const studentOptions = students.map((s) => ({ id: s.id, name: s.name, hint: [s.className, `#${s.registrationNumber}`].filter(Boolean).join(" · ") }));

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">People</h1>
          <p className="mt-1 text-sm text-slate-500">Create logins for teachers and parents, and control what they can see.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/engagement" className="btn bg-white text-slate-700 ring-1 ring-slate-200 hover:ring-slate-300">
            <Activity className="h-4 w-4" /> Parent engagement
          </Link>
          <Link href="/admin/import" className="btn bg-white text-slate-700 ring-1 ring-slate-200 hover:ring-slate-300">
            <Upload className="h-4 w-4" /> Import from CSV
          </Link>
          {/* On phones the form sits below the list; this jumps to it. */}
          <a href="#add-person" className="btn-primary lg:hidden">
            <UserPlus className="h-4 w-4" /> Add person
          </a>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section className="card min-w-0 overflow-hidden">
          <ScrollRow className="flex gap-1 border-b border-slate-100 p-2">
            {FILTERS.map((f) => {
              const count = f.role ? everyone.filter((p) => p.role === f.role).length : everyone.length;
              const active = f.role === role;
              return (
                <Link
                  key={f.label}
                  href={f.role ? `/admin/people?role=${f.role}` : "/admin/people"}
                  aria-current={active ? "page" : undefined}
                  className={`rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap transition ${
                    active ? "bg-slate-100 text-slate-900" : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {f.label} <span className="ml-1 text-xs text-slate-400">{count}</span>
                </Link>
              );
            })}
          </ScrollRow>

          <ul className="divide-y divide-slate-100">
            {people.map((p) => (
              <li key={p.id} className="flex items-center gap-3 px-4 py-3.5 sm:px-5">
                <Avatar name={p.name} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-slate-900">{p.name}</span>
                    <RoleBadge role={p.role} />
                    {p.invitePending && (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">Invite sent</span>
                    )}
                    {p.mustChangePassword && (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">Temporary password</span>
                    )}
                  </div>
                  <p className="truncate text-xs text-slate-500">
                    {p.email}
                    {p.title ? ` · ${p.title}` : ""}
                  </p>
                  {p.links.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {p.links.map((l) => (
                        <span key={l} className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">
                          {p.role === "PARENT" ? "👧 " : ""}
                          {l}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <EditPersonButton person={p} classes={classOptions} students={studentOptions} />
                {p.id !== admin.id && <ResetPasswordButton person={{ id: p.id, name: p.name, email: p.email, neverSignedIn: p.neverSignedIn }} />}
                {p.id !== admin.id && (
                  <ConfirmDelete
                    action={deletePerson.bind(null, p.id)}
                    message={`Remove ${p.name}? They will no longer be able to sign in, and their posts will be deleted.`}
                    label={`Remove ${p.name}`}
                  />
                )}
              </li>
            ))}
          </ul>
        </section>

        <div id="add-person" className="scroll-mt-20">
          <AddPersonForm classes={classes} students={students} />
        </div>
      </div>
    </div>
  );
}
