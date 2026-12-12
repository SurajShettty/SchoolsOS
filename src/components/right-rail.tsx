import Link from "next/link";
import { ChevronRight, ClipboardCheck, UserRoundX } from "lucide-react";
import { absentToday } from "@/lib/absences";
import { describeAbsence, dayIn } from "@/lib/absence-meta";
import type { CurrentUser } from "@/lib/auth";
import { childrenOf, classesForUser, pendingConsents, schoolStats, upcomingEvents } from "@/lib/queries";
import { eventParts } from "@/lib/format";
import { Avatar } from "./avatar";

export async function RightRail({ user }: { user: CurrentUser }) {
  const events = await upcomingEvents(user, 4);

  return (
    <aside className="space-y-5">
      {user.role === "PARENT" && <PendingConsentCard parentId={user.id} />}
      {user.role !== "PARENT" && <AwayTodayCard user={user} />}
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
              const p = eventParts(e.eventAt, e.timeZone, e.eventEndAt);
              return (
                <li key={e.id} className="flex gap-3">
                  <div className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl bg-emerald-50 text-center">
                    <span className="text-[9px] font-semibold tracking-wider text-emerald-600">{p.month}</span>
                    <span className="text-base leading-none font-semibold text-slate-900">{p.day}</span>
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900">{e.title}</p>
                    <p className="truncate text-xs text-slate-500">
                      {p.range}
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

/** Staff: children reported away, late or leaving early today. */
async function AwayTodayCard({ user }: { user: CurrentUser }) {
  const items = await absentToday(user);
  const today = dayIn(user.schoolTimeZone);
  const unseen = items.filter((a) => !a.seenBy).length;
  return (
    <section className="card p-5" aria-label="Away today">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <UserRoundX className="h-4 w-4 text-rose-600" /> Away today
          {unseen > 0 && <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-semibold text-white">{unseen} new</span>}
        </h2>
        <Link href="/absences" className="text-xs font-medium text-brand-600 hover:text-brand-700">See all</Link>
      </div>
      {items.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">No one reported away.</p>
      ) : (
        <ul className="mt-3 space-y-2.5">
          {items.slice(0, 5).map((a) => (
            <li key={a.id} className="flex items-center gap-2.5">
              <Avatar name={a.studentName} size="sm" />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-900">{a.studentName}</p>
                <p className="truncate text-xs text-slate-500">
                  {describeAbsence(a, today)}
                  {a.className ? ` · ${a.className}` : ""}
                </p>
              </div>
            </li>
          ))}
          {items.length > 5 && <li className="text-xs text-slate-500">and {items.length - 5} more</li>}
        </ul>
      )}
    </section>
  );
}

/** Permission slips this parent still needs to answer. Hidden when there are none. */
export async function PendingConsentCard({ parentId }: { parentId: number }) {
  const items = await pendingConsents(parentId);
  if (!items.length) return null;
  return (
    <section className="card border-violet-200 p-5" aria-label="Waiting for your answer">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
        <ClipboardCheck className="h-4 w-4 text-violet-600" /> Waiting for your answer
        <span className="ml-auto rounded-full bg-violet-600 px-2 py-0.5 text-[11px] font-semibold text-white">{items.length}</span>
      </h2>
      <ul className="mt-3 -mx-2">
        {items.map((i) => (
          <li key={i.postId}>
            <Link href={`/posts/${i.postId}`} className="block rounded-lg px-2 py-2 hover:bg-slate-50">
              <p className="truncate text-sm font-medium text-slate-900">{i.title}</p>
              <p className="truncate text-xs text-slate-500">
                For {i.children.join(", ")}
                {i.respondBy && ` · by ${eventParts(i.respondBy, i.timeZone).full}`}
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </section>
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
    { label: "Students", value: s.students, href: "/admin/students" },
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

