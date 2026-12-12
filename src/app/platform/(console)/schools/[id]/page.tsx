import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Check, Circle } from "lucide-react";
import { parseRange, RANGES } from "@/lib/dashboard";
import { schoolDetail, setupSteps } from "@/lib/platform";
import { DashboardFilters } from "@/components/dashboard/filters";
import { TimeChart } from "@/components/dashboard/time-chart";
import { shortDate } from "@/components/dashboard/format";
import { Empty, Panel, StatTile, TableView, pct } from "@/components/dashboard/parts";
import { ago, fullDate, schoolStatus, StatusBadge } from "@/components/platform/parts";

export const metadata = { title: "School" };

const KIND_LABEL: Record<string, string> = {
  invite: "Invites",
  reset: "Password resets",
  post: "New posts",
  reminder: "Reminders",
  message: "Messages",
  meeting: "Meetings",
  absence: "Absences",
};

export default async function PlatformSchoolPage({ params, searchParams }: PageProps<"/platform/schools/[id]">) {
  const { id: raw } = await params;
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  const sp = await searchParams;
  const days = parseRange(typeof sp.range === "string" ? sp.range : undefined);
  const d = await schoolDetail(id, days);
  if (!d) notFound();
  const r = d.row;
  const period = `${days} days`;
  const activeShare = pct(r.activeParents, r.parents);
  const emailsTotal = r.emailsSent + r.emailsFailed;
  const activityPeak = Math.max(0, ...d.activity.map((p) => p.value));
  const postTotal = d.posts.reduce((s, p) => s + p.value, 0);
  const steps = [...setupSteps(r), { label: "First post published", done: d.everPosted }];
  const doneSteps = steps.filter((s) => s.done).length;
  const when = (iso: string) =>
    new Date(iso).toLocaleString("en-GB", { timeZone: d.timeZone, day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-10">
      <Link href={`/platform${days !== 30 ? `?range=${days}` : ""}`} className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-800">
        <ArrowLeft className="h-4 w-4" aria-hidden /> All schools
      </Link>

      <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="min-w-0 text-2xl font-semibold tracking-tight break-words text-slate-900">{r.name}</h1>
            <StatusBadge status={schoolStatus(r, d.asOf)} />
          </div>
          <p className="mt-1 text-sm text-slate-500">
            Joined {fullDate(r.createdAt)} · {d.timeZone} · last active {ago(r.lastActive, d.asOf, "never").toLowerCase()}
          </p>
          {d.tagline && <p className="mt-1 text-sm text-slate-500">{d.tagline}</p>}
        </div>
        <DashboardFilters days={days} ranges={RANGES} classId={null} classes={[]} allLabel="" />
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6 md:gap-4">
        <StatTile
          hero
          label="Active parents"
          value={activeShare === null ? "–" : `${activeShare}%`}
          sub={`${r.activeParents} of ${r.parents} parents used SchoolsOS in the last ${period} · ${r.neverParents} never signed in`}
        />
        <StatTile label="Students" value={String(r.students)} sub={`${r.classes} ${r.classes === 1 ? "class" : "classes"}`} />
        <StatTile label="Staff" value={String(r.admins + r.teachers)} sub={`${r.admins} ${r.admins === 1 ? "admin" : "admins"} · ${r.teachers} ${r.teachers === 1 ? "teacher" : "teachers"}`} />
        <StatTile label="Posts published" value={String(r.posts)} sub={`In the last ${period}`} />
        <StatTile
          label="Emails failed"
          value={String(r.emailsFailed)}
          sub={emailsTotal ? `${pct(r.emailsFailed, emailsTotal)}% of ${emailsTotal} sent` : "No emails sent"}
        />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Panel title="People active" sub={`Staff and parents who did something, per day (${d.timeZone})`}>
          {activityPeak === 0 ? (
            <Empty>No activity in the last {period}.</Empty>
          ) : (
            <TimeChart
              points={d.activity}
              variant="area"
              seriesLabel="people active"
              summary={`People active per day at ${r.name} over the last ${period}, up to ${activityPeak} on the busiest day.`}
            />
          )}
          <TableView caption="People active per day" head={["Day", "People active"]} rows={[...d.activity].reverse().map((p) => [shortDate(p.date, true), p.value])} />
        </Panel>
        <Panel title="Posts published" sub={`Posts that went live, per day (${d.timeZone})`}>
          {postTotal === 0 ? (
            <Empty>No posts in the last {period}.</Empty>
          ) : (
            <TimeChart
              points={d.posts}
              variant="column"
              seriesLabel="posts"
              summary={`Posts published per day at ${r.name} over the last ${period}; ${postTotal} in all.`}
            />
          )}
          <TableView caption="Posts published per day" head={["Day", "Posts"]} rows={[...d.posts].reverse().map((p) => [shortDate(p.date, true), p.value])} />
        </Panel>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Panel title="School admins" sub="Who to contact at this school">
          {d.admins.length === 0 ? (
            <Empty>This school has no admin.</Empty>
          ) : (
            <ul className="divide-y divide-slate-100">
              {d.admins.map((a) => (
                <li key={a.id} className="py-2.5 first:pt-0 last:pb-0">
                  <p className="text-sm font-medium text-slate-800">
                    {a.name}
                    {a.title && <span className="font-normal text-slate-500"> · {a.title}</span>}
                  </p>
                  <a href={`mailto:${a.email}`} className="block truncate text-sm text-brand-700 hover:underline">{a.email}</a>
                  <p className="text-xs text-slate-500">Last signed in: {ago(a.lastSeen, d.asOf).toLowerCase()}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Setup" sub={`${doneSteps} of ${steps.length} done`}>
          <ul className="space-y-2.5">
            {steps.map((s) => (
              <li key={s.label} className="flex items-center gap-2.5 text-sm">
                {s.done ? (
                  <Check className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
                ) : (
                  <Circle className="h-4 w-4 shrink-0 text-slate-300" aria-hidden />
                )}
                <span className={s.done ? "text-slate-700" : "text-slate-500"}>{s.label}</span>
                <span className="sr-only">{s.done ? "(done)" : "(not yet)"}</span>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title="Email" sub={`By kind, last ${period}`}>
          {d.emailKinds.length === 0 ? (
            <Empty>No emails in the last {period}.</Empty>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-slate-500">
                <tr>
                  <th scope="col" className="pb-2 font-medium">Kind</th>
                  <th scope="col" className="pb-2 text-right font-medium">Sent</th>
                  <th scope="col" className="pb-2 pl-3 text-right font-medium">Failed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100" style={{ fontVariantNumeric: "tabular-nums" }}>
                {d.emailKinds.map((k) => (
                  <tr key={k.kind}>
                    <th scope="row" className="py-2 font-normal text-slate-700">{KIND_LABEL[k.kind] ?? k.kind}</th>
                    <td className="py-2 text-right text-slate-700">{k.sent}</td>
                    <td className={`py-2 text-right ${k.failed ? "font-medium text-rose-700" : "text-slate-400"}`}>{k.failed || "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
      </div>

      {d.failures.length > 0 && (
        <Panel title="Recent email failures" sub="Addresses are hidden, apart from their domain" className="mt-4">
          <ul className="divide-y divide-slate-100">
            {d.failures.map((f) => (
              <li key={f.id} className="py-2.5 first:pt-0 last:pb-0">
                <p className="text-xs text-slate-500">{KIND_LABEL[f.kind] ?? f.kind} · {when(f.at)}</p>
                <p className="mt-0.5 font-mono text-xs break-words text-slate-700">{f.error}</p>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}
