import Link from "next/link";
import { Heart, MessageSquare } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { dashboardData, parseRange, RANGES } from "@/lib/dashboard";
import { DashboardFilters } from "@/components/dashboard/filters";
import { TimeChart } from "@/components/dashboard/time-chart";
import { shortDate } from "@/components/dashboard/format";
import { Delta, Empty, Meter, Panel, StatTile, TableView, pct } from "@/components/dashboard/parts";

export const metadata = { title: "Dashboard" };

const TYPE_LABEL: Record<string, string> = { UPDATE: "Update", ANNOUNCEMENT: "Announcement", EVENT: "Event", POLL: "Poll" };
const AWAY_KINDS = { absent: "away all day", late: "arriving late", early: "leaving early" };

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const user = await requireUser(["ADMIN", "TEACHER"]);
  const sp = await searchParams;
  const days = parseRange(typeof sp.range === "string" ? sp.range : undefined);
  const requested = Number(typeof sp.class === "string" ? sp.class : NaN);
  const d = await dashboardData(user, days, Number.isInteger(requested) ? requested : null);

  const teacher = user.role === "TEACHER";
  const tz = user.schoolTimeZone;
  const period = `${days} days`;
  const className = d.classOptions.find((c) => c.id === d.classId)?.name;
  const scopeText = className ?? (teacher ? (d.classOptions.length ? "Your classes" : "No classes yet") : "Whole school");
  const posts = teacher ? "your posts" : "posts";

  const activeShare = pct(d.parents.active, d.parents.total);
  const rate = pct(d.reach.opened, d.reach.audience);
  const prevRate = pct(d.prevReach.opened, d.prevReach.audience);
  const awayToday = d.away.at(-1)?.value ?? 0;
  const awayTotal = d.away.reduce((s, p) => s + p.value, 0);
  const activityPeak = Math.max(0, ...d.activity.map((p) => p.value));
  const dateTime = (iso: string) =>
    new Date(iso).toLocaleString("en-GB", { timeZone: tz, day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

  if (teacher && !d.classOptions.length) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-10">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Dashboard</h1>
        <div className="mt-6">
          <Empty>You aren&apos;t teaching any classes yet. Once an admin adds you to a class, its numbers show here.</Empty>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Dashboard</h1>
          <p className="mt-1 text-sm text-slate-500">
            {scopeText} · last {period}
            {teacher && " · open rates count your own posts"}
          </p>
        </div>
        <DashboardFilters
          days={days}
          ranges={RANGES}
          classId={d.classId}
          classes={d.classOptions}
          allLabel={teacher ? "All your classes" : "Whole school"}
        />
      </div>

      {/* KPI row */}
      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6 md:gap-4">
        <StatTile
          hero
          label="Active parents"
          value={activeShare === null ? "–" : `${activeShare}%`}
          sub={`${d.parents.active} of ${d.parents.total} parents used SchoolsOS in the last ${period}`}
        />
        <StatTile
          label={teacher ? "Your posts opened" : "Posts opened"}
          value={rate === null ? "–" : `${rate}%`}
          sub={d.reach.audience ? `${d.reach.opened} of ${d.reach.audience} parent views` : `No ${posts} in this period`}
          delta={rate !== null && <Delta change={prevRate === null ? null : rate - prevRate} unit="pts" period={period} goodWhenUp />}
        />
        <StatTile
          label={teacher ? "Your posts" : "Posts published"}
          value={String(d.reach.posts)}
          delta={<Delta change={d.prevReach.posts || d.reach.posts ? d.reach.posts - d.prevReach.posts : null} unit="" period={period} />}
        />
        <StatTile label="Away today" value={String(awayToday)} sub={`${awayTotal} student-days in the last ${period}`} href="/absences" />
        {teacher ? (
          <StatTile
            label="Awaiting your reply"
            value={String(d.awaitingReply ?? 0)}
            sub={d.awaitingReply ? "Conversations where a parent wrote last" : "You're all caught up"}
            href="/messages"
          />
        ) : (
          <StatTile
            label="Never signed in"
            value={String(d.parents.never)}
            sub={d.parents.never ? "Parents to follow up with" : "Every parent has signed in"}
            href="/admin/engagement?show=never"
          />
        )}
      </div>

      {/* Over time */}
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Panel title="Parent activity" sub="Parents who opened, answered or wrote something, per day">
          {activityPeak === 0 ? (
            <Empty>No parent activity in the last {period}.</Empty>
          ) : (
            <TimeChart
              points={d.activity}
              variant="area"
              seriesLabel="parents active"
              summary={`Parents active per day over the last ${period}, up to ${activityPeak} on the busiest day.`}
            />
          )}
          <TableView
            caption="Parents active per day"
            head={["Day", "Parents active"]}
            rows={[...d.activity].reverse().map((p) => [shortDate(p.date, true), p.value])}
          />
        </Panel>
        <Panel title="Students away" sub="Students reported away, late or leaving early, per day">
          {awayTotal === 0 ? (
            <Empty>No absences reported in the last {period}.</Empty>
          ) : (
            <TimeChart
              points={d.away}
              variant="column"
              seriesLabel="students away"
              detailLabels={AWAY_KINDS}
              summary={`Students away per day over the last ${period}; ${awayTotal} student-days in all, ${awayToday} today.`}
            />
          )}
          <TableView
            caption="Students away per day"
            head={["Day", "Away all day", "Late", "Leaving early", "Total"]}
            rows={[...d.away].reverse().map((p) => [shortDate(p.date, true), p.detail!.absent, p.detail!.late, p.detail!.early, p.value])}
          />
        </Panel>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-5">
        {/* Classes */}
        <Panel title={teacher ? "Your classes" : "Classes"} sub={`Parents active and ${posts} opened, last ${period}`} className="lg:col-span-3">
          {d.classRows.length === 0 ? (
            <Empty>No classes yet.</Empty>
          ) : (
            <div className="relative -mx-5 overflow-x-auto px-5">
              <table className="w-full min-w-[520px] text-left text-sm">
                <thead className="text-xs text-slate-500">
                  <tr>
                    <th scope="col" className="pb-2 font-medium">Class</th>
                    <th scope="col" className="pb-2 font-medium">Parents active</th>
                    <th scope="col" className="pb-2 font-medium">{teacher ? "Your posts opened" : "Posts opened"}</th>
                    <th scope="col" className="pb-2 pl-3 text-right font-medium">No parent</th>
                    <th scope="col" className="pb-2 pl-4 text-right font-medium">Absences</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100" style={{ fontVariantNumeric: "tabular-nums" }}>
                  {d.classRows.map((c) => {
                    const active = pct(c.activeParents, c.parents);
                    const opened = pct(c.opened, c.audience);
                    const noParent = c.students - c.withParent;
                    return (
                      <tr key={c.id}>
                        <th scope="row" className="py-2.5 pr-3 font-medium text-slate-800">
                          <Link href={`/dashboard?${new URLSearchParams({ ...(days !== 30 ? { range: String(days) } : {}), class: String(c.id) })}`} className="hover:text-brand-700">
                            {c.name}
                          </Link>
                          <span className="block text-xs font-normal text-slate-400">{c.students} {c.students === 1 ? "student" : "students"}</span>
                        </th>
                        <td className="py-2.5 pr-4">
                          <MeterCell value={c.activeParents} max={c.parents} pctValue={active} label={`${c.name}: parents active`} empty="No parents" />
                        </td>
                        <td className="py-2.5 pr-4">
                          <MeterCell value={c.opened} max={c.audience} pctValue={opened} label={`${c.name}: posts opened`} empty="No posts" />
                        </td>
                        <td className={`py-2.5 text-right ${noParent ? "font-medium text-amber-700" : "text-slate-400"}`}>
                          {noParent || "–"}
                          {noParent > 0 && <span className="sr-only"> students with no parent account</span>}
                        </td>
                        <td className="py-2.5 text-right text-slate-700">{c.absences}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-3 text-xs text-slate-400">
            <em>No parent</em>: students without a linked parent account, who miss posts and need paper slips.
          </p>
        </Panel>

        {/* Things waiting on answers */}
        <div className="min-w-0 space-y-4 lg:col-span-2">
          <Panel title="Permission slips" sub="Still taking answers">
            {d.slips.length === 0 ? (
              <Empty>No open permission slips.</Empty>
            ) : (
              <ul className="space-y-3.5">
                {d.slips.map((s) => (
                  <li key={s.id}>
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <Link href={`/posts/${s.id}`} className="min-w-0 truncate font-medium text-slate-800 hover:text-brand-700">{s.title}</Link>
                      <span className="shrink-0 text-slate-700" style={{ fontVariantNumeric: "tabular-nums" }}>
                        {s.answered}/{s.total}
                      </span>
                    </div>
                    <div className="mt-1.5">
                      <Meter value={s.answered} max={s.total} label={`${s.title}: ${s.answered} of ${s.total} children answered`} />
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {s.total - s.answered} waiting{s.respondBy ? ` · reply by ${dateTime(s.respondBy)}` : ""}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          {d.meetings.length > 0 && (
            <Panel title="Parent–teacher meetings" sub="Coming up">
              <ul className="space-y-3.5">
                {d.meetings.map((m) => (
                  <li key={m.id}>
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <Link href={`/meetings/${m.id}`} className="min-w-0 truncate font-medium text-slate-800 hover:text-brand-700">{m.title}</Link>
                      <span className="shrink-0 text-slate-700" style={{ fontVariantNumeric: "tabular-nums" }}>{m.booked}/{m.total}</span>
                    </div>
                    <div className="mt-1.5">
                      <Meter value={m.booked} max={m.total} label={`${m.title}: ${m.booked} of ${m.total} slots booked`} />
                    </div>
                    <p className="mt-1 text-xs text-slate-500">{m.className} · from {dateTime(m.firstStart)}</p>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      </div>

      {/* Recent posts */}
      <Panel title={teacher ? "Your recent posts" : "Recent posts"} sub="Share of the parents each post reached who opened it" className="mt-4">
        {d.recentPosts.length === 0 ? (
          <Empty>No {posts} in the last {period}.</Empty>
        ) : (
          <ul className="divide-y divide-slate-100">
            {d.recentPosts.map((p) => {
              const opened = pct(p.opened, p.audience);
              return (
                <li key={p.id} className="grid grid-cols-1 gap-x-6 gap-y-1.5 py-3 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,1fr)_minmax(0,16rem)_auto] sm:items-center">
                  <div className="min-w-0">
                    <Link href={`/posts/${p.id}`} className="block truncate text-sm font-medium text-slate-800 hover:text-brand-700">{p.title}</Link>
                    <p className="text-xs text-slate-500">{TYPE_LABEL[p.type] ?? p.type} · {dateTime(p.createdAt)}</p>
                  </div>
                  <MeterCell value={p.opened} max={p.audience} pctValue={opened} label={`${p.title}: opened by ${p.opened} of ${p.audience} parents`} empty="No parents reached" />
                  <p className="flex items-center gap-3 text-xs text-slate-500" style={{ fontVariantNumeric: "tabular-nums" }}>
                    <span className="inline-flex items-center gap-1" title="Reactions"><Heart className="h-3.5 w-3.5" aria-hidden />{p.reactions}<span className="sr-only"> reactions</span></span>
                    <span className="inline-flex items-center gap-1" title="Comments"><MessageSquare className="h-3.5 w-3.5" aria-hidden />{p.comments}<span className="sr-only"> comments</span></span>
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}

function MeterCell({ value, max, pctValue, label, empty }: { value: number; max: number; pctValue: number | null; label: string; empty: string }) {
  if (pctValue === null) return <span className="text-xs text-slate-400">{empty}</span>;
  return (
    <div className="flex items-center gap-3">
      <div className="min-w-16 flex-1">
        <Meter value={value} max={max} label={label} />
      </div>
      <span className="w-20 shrink-0 text-right text-xs text-slate-500">
        <span className="text-sm font-medium text-slate-800">{pctValue}%</span> {value}/{max}
      </span>
    </div>
  );
}
