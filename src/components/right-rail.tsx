import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { CurrentUser } from "@/lib/auth";
import { childrenOf, classesForUser, schoolStats, upcomingEvents } from "@/lib/queries";
import { eventParts } from "@/lib/format";
import { Avatar } from "./avatar";

export async function RightRail({ user }: { user: CurrentUser }) {
  const events = await upcomingEvents(user, 4);

  return (
    <aside className="space-y-5">
      <section className="card p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Upcoming events</h2>
          <Link href="/events" className="text-xs font-medium text-brand-600 hover:text-brand-700">See all</Link>
        </div>
        {events.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">Nothing scheduled yet.</p>
        ) : (
          <ul className="mt-4 space-y-4">
            {events.map((e) => {
              const p = eventParts(e.eventAt);
              return (
                <li key={e.id} className="flex gap-3">
                  <div className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl bg-emerald-50 text-center">
                    <span className="text-[9px] font-semibold tracking-wider text-emerald-600">{p.month}</span>
                    <span className="text-base leading-none font-semibold text-slate-900">{p.day}</span>
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900">{e.title}</p>
                    <p className="truncate text-xs text-slate-500">
                      {p.time}
                      {e.className ? ` · ${e.className}` : ""}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {user.role === "PARENT" && <ChildrenCard parentId={user.id} />}
      {user.role === "TEACHER" && <ClassesCard user={user} />}
      {user.role === "ADMIN" && <StatsCard schoolId={user.schoolId} />}
    </aside>
  );
}

async function ChildrenCard({ parentId }: { parentId: number }) {
  const kids = await childrenOf(parentId);
  return (
    <section className="card p-5">
      <h2 className="text-sm font-semibold text-slate-900">Your children</h2>
      {kids.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">No children linked yet. Ask the school office to add them.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {kids.map((k) => (
            <li key={k.id} className="flex items-center gap-3">
              <Avatar name={k.name} size="sm" />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-900">{k.name}</p>
                <p className="text-xs text-slate-500">{k.className ?? "No class yet"}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

async function ClassesCard({ user }: { user: CurrentUser }) {
  const classes = await classesForUser(user);
  return (
    <section className="card p-5">
      <h2 className="text-sm font-semibold text-slate-900">Your classes</h2>
      {classes.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">You aren&apos;t assigned to a class yet.</p>
      ) : (
        <ul className="mt-3 -mx-2">
          {classes.map((c) => (
            <li key={c.id}>
              <Link href={`/?class=${c.id}`} className="flex items-center justify-between rounded-lg px-2 py-2 text-sm text-slate-700 hover:bg-slate-50">
                {c.name}
                <ChevronRight className="h-4 w-4 text-slate-300" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

async function StatsCard({ schoolId }: { schoolId: number }) {
  const s = await schoolStats(schoolId);
  const items = [
    { label: "Teachers", value: s.teachers, href: "/admin/people" },
    { label: "Parents", value: s.parents, href: "/admin/people" },
    { label: "Students", value: s.students, href: "/admin/classes" },
    { label: "Classes", value: s.classes, href: "/admin/classes" },
  ];
  return (
    <section className="card p-5">
      <h2 className="text-sm font-semibold text-slate-900">Your school</h2>
      <div className="mt-4 grid grid-cols-2 gap-3">
        {items.map((i) => (
          <Link key={i.label} href={i.href} className="rounded-xl bg-slate-50 p-3 transition hover:bg-slate-100">
            <p className="text-xl font-semibold text-slate-900">{i.value}</p>
            <p className="text-xs text-slate-500">{i.label}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}

