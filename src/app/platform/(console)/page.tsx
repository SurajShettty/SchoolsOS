import Link from "next/link";
import { parseRange, RANGES } from "@/lib/dashboard";
import { parseSort, platformOverview, QUIET_DAYS } from "@/lib/platform";
import { DashboardFilters } from "@/components/dashboard/filters";
import { TimeChart } from "@/components/dashboard/time-chart";
import { shortDate } from "@/components/dashboard/format";
import { Delta, Empty, Meter, Panel, StatTile, TableView, pct } from "@/components/dashboard/parts";
import { ago, fullDate, SchoolFilters, schoolStatus, StatusBadge } from "@/components/platform/parts";

export const metadata = { title: "All schools" };

const n = (v: number) => v.toLocaleString("en-GB");

export default async function PlatformDashboard({ searchParams }: PageProps<"/platform">) {
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const days = parseRange(one("range"));
  const sort = parseSort(one("sort"));
  const q = (one("q") ?? "").slice(0, 100);
  const d = await platformOverview(days, q, sort);
  const t = d.totals;
  const period = `${days} days`;

  const activeParents = pct(t.activeParents, t.parents);
  const failRate = pct(t.emailsFailed, t.emailsSent + t.emailsFailed);
  const activityPeak = Math.max(0, ...d.activity.map((p) => p.value));
  const postTotal = d.posts.reduce((s, p) => s + p.value, 0);
  const schoolHref = (id: number) => `/platform/schools/${id}${days !== 30 ? `?range=${days}` : ""}`;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">All schools</h1>
          <p className="mt-1 text-sm text-slate-500">Every school on SchoolsOS · last {period}</p>
        </div>
        <DashboardFilters days={days} ranges={RANGES} classId={null} classes={[]} allLabel="" />
      </div>

      {/* KPI row */}
      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6 md:gap-4">
        <StatTile
          hero
          label="Schools"
          value={n(t.schools)}
          sub={
            <>
              {t.activeSchools} used SchoolsOS in the last {period}
              {t.quietSchools > 0 && <> · {t.quietSchools} quiet for {QUIET_DAYS}+ days</>}
              {" "}· {n(t.students)} students in all
            </>
          }
          delta={
            <span className="text-slate-500">
              <span className="font-medium text-slate-800">{t.newSchools} new</span> in the last {period} ({t.prevNewSchools} the {period} before)
            </span>
          }
        />
        <StatTile
          label="Active parents"
          value={activeParents === null ? "–" : `${activeParents}%`}
          sub={`${n(t.activeParents)} of ${n(t.parents)} parents`}
        />
        <StatTile
          label="Posts published"
          value={n(t.posts)}
          delta={<Delta change={t.posts || t.prevPosts ? t.posts - t.prevPosts : null} unit="" period={period} />}
        />
        <StatTile
          label="Emails failed"
          value={n(t.emailsFailed)}
          sub={t.emailsSent + t.emailsFailed ? `${failRate}% of ${n(t.emailsSent + t.emailsFailed)} sent` : "No emails sent"}
        />
        <StatTile
          label="Accounts"
          value={n(t.admins + t.teachers + t.parents)}
          sub={`${n(t.admins)} admins · ${n(t.teachers)} teachers · ${n(t.parents)} parents`}
        />
      </div>

      {/* Over time */}
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Panel title="People active" sub="Staff and parents who posted, opened, answered or wrote something, per day (UTC)">
          {activityPeak === 0 ? (
            <Empty>No activity in the last {period}.</Empty>
          ) : (
            <TimeChart
              points={d.activity}
              variant="area"
              seriesLabel="people active"
              summary={`People active per day across all schools over the last ${period}, up to ${activityPeak} on the busiest day.`}
            />
          )}
          <TableView
            caption="People active per day"
            head={["Day", "People active"]}
            rows={[...d.activity].reverse().map((p) => [shortDate(p.date, true), p.value])}
          />
        </Panel>
        <Panel title="Posts published" sub="Posts that went live, per day (UTC)">
          {postTotal === 0 ? (
            <Empty>No posts in the last {period}.</Empty>
          ) : (
            <TimeChart
              points={d.posts}
              variant="column"
              seriesLabel="posts"
              summary={`Posts published per day across all schools over the last ${period}; ${postTotal} in all.`}
            />
          )}
          <TableView
            caption="Posts published per day"
            head={["Day", "Posts"]}
            rows={[...d.posts].reverse().map((p) => [shortDate(p.date, true), p.value])}
          />
        </Panel>
      </div>

      {/* Schools */}
      <Panel
        title="Schools"
        sub={q ? `${d.schools.length} matching “${q}”` : `${d.schools.length} schools · parents active, posts and emails over the last ${period}`}
        className="mt-4"
      >
        <div className="mb-4">
          <SchoolFilters q={q} sort={sort} days={days} />
        </div>
        {d.schools.length === 0 ? (
          <Empty>{q ? "No school matches that search." : "No schools yet."}</Empty>
        ) : (
          <div className="relative -mx-5 overflow-x-auto px-5">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="text-xs text-slate-500">
                <tr>
                  <th scope="col" className="pb-2 font-medium">School</th>
                  <th scope="col" className="pb-2 font-medium">Status</th>
                  <th scope="col" className="pb-2 font-medium">Parents active</th>
                  <th scope="col" className="pb-2 pl-3 text-right font-medium">Students</th>
                  <th scope="col" className="pb-2 pl-3 text-right font-medium">Posts</th>
                  <th scope="col" className="pb-2 pl-3 text-right font-medium">Emails failed</th>
                  <th scope="col" className="pb-2 pl-4 text-right font-medium">Last active</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100" style={{ fontVariantNumeric: "tabular-nums" }}>
                {d.schools.map((s) => {
                  const active = pct(s.activeParents, s.parents);
                  return (
                    <tr key={s.id}>
                      <th scope="row" className="max-w-[16rem] py-2.5 pr-3 font-medium text-slate-800">
                        <Link href={schoolHref(s.id)} className="block truncate hover:text-brand-700">{s.name}</Link>
                        <span className="block text-xs font-normal text-slate-400">Joined {fullDate(s.createdAt)}</span>
                      </th>
                      <td className="py-2.5 pr-3"><StatusBadge status={schoolStatus(s, d.asOf)} /></td>
                      <td className="py-2.5 pr-4">
                        {active === null ? (
                          <span className="text-xs text-slate-400">No parents</span>
                        ) : (
                          <div className="flex items-center gap-3">
                            <div className="min-w-16 flex-1">
                              <Meter value={s.activeParents} max={s.parents} label={`${s.name}: parents active`} />
                            </div>
                            <span className="w-20 shrink-0 text-right text-xs text-slate-500">
                              <span className="text-sm font-medium text-slate-800">{active}%</span> {s.activeParents}/{s.parents}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 text-right text-slate-700">{n(s.students)}</td>
                      <td className="py-2.5 text-right text-slate-700">{n(s.posts)}</td>
                      <td className={`py-2.5 text-right ${s.emailsFailed ? "font-medium text-rose-700" : "text-slate-400"}`}>
                        {s.emailsFailed || "–"}
                      </td>
                      <td className="py-2.5 pl-4 text-right whitespace-nowrap text-slate-600">{ago(s.lastActive, d.asOf)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs text-slate-400">
          <em>Setting up</em>: no classes, teachers, students or parents yet, or no parent has signed in. <em>Quiet</em>: nobody has
          signed in for {QUIET_DAYS} days.
        </p>
      </Panel>
    </div>
  );
}
