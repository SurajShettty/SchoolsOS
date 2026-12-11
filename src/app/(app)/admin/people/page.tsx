import Link from "next/link";
import { requireUser, type Role } from "@/lib/auth";
import { listClasses, listPeople, listStudents } from "@/lib/queries";
import { deletePerson } from "@/lib/actions";
import { Avatar } from "@/components/avatar";
import { RoleBadge } from "@/components/badges";
import { AddPersonForm } from "@/components/admin/add-person-form";
import { ConfirmDelete } from "@/components/admin/confirm-button";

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
  const everyone = listPeople(admin.schoolId);
  const people = role ? everyone.filter((p) => p.role === role) : everyone;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-10">
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900">People</h1>
      <p className="mt-1 text-sm text-slate-500">Create logins for teachers and parents, and control what they can see.</p>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section className="card min-w-0 overflow-hidden">
          <div className="flex gap-1 overflow-x-auto border-b border-slate-100 p-2">
            {FILTERS.map((f) => {
              const count = f.role ? everyone.filter((p) => p.role === f.role).length : everyone.length;
              const active = f.role === role;
              return (
                <Link
                  key={f.label}
                  href={f.role ? `/admin/people?role=${f.role}` : "/admin/people"}
                  className={`rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap transition ${
                    active ? "bg-slate-100 text-slate-900" : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {f.label} <span className="ml-1 text-xs text-slate-400">{count}</span>
                </Link>
              );
            })}
          </div>

          <ul className="divide-y divide-slate-100">
            {people.map((p) => (
              <li key={p.id} className="flex items-center gap-3 px-4 py-3.5 sm:px-5">
                <Avatar name={p.name} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-slate-900">{p.name}</span>
                    <RoleBadge role={p.role} />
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

        <div>
          <AddPersonForm classes={listClasses(admin.schoolId)} students={listStudents(admin.schoolId)} />
        </div>
      </div>
    </div>
  );
}
