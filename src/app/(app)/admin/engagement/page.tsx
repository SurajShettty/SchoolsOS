import Link from "next/link";
import { ArrowLeft, BellOff, Eye, MailOpen, PartyPopper, UserRoundX, Users } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { ENGAGEMENT_DAYS, listClasses, parentEngagement, RARELY_OPENS, type ParentEngagement, type ParentFollowUp } from "@/lib/queries";
import { Avatar } from "@/components/avatar";
import { ScrollRow } from "@/components/scroll-row";
import { PasswordLinkButton } from "@/components/admin/password-link-button";
import { EngagementActions } from "@/components/admin/engagement-actions";

export const metadata = { title: "Parent engagement" };

const FILTERS: { key: string; label: string; match: (p: ParentEngagement) => boolean }[] = [
  { key: "follow-up", label: "Needs follow-up", match: (p) => p.followUp !== null },
  { key: "never", label: "Never signed in", match: (p) => p.followUp === "never" },
  { key: "inactive", label: `Not seen in ${ENGAGEMENT_DAYS}+ days`, match: (p) => p.followUp === "inactive" },
  { key: "rarely", label: "Rarely open posts", match: (p) => p.followUp === "rarely" },
  { key: "all", label: "All parents", match: () => true },
];

const ORDER: Record<NonNullable<ParentFollowUp>, number> = { never: 0, inactive: 1, rarely: 2 };

function daysAgo(iso: string, now: number): string {
  const days = Math.floor((now - Date.parse(iso)) / 864e5);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 90) return `${days} days ago`;
  return "over 3 months ago";
}

export default async function EngagementPage({ searchParams }: PageProps<"/admin/engagement">) {
  const admin = await requireUser(["ADMIN"]);
  const sp = await searchParams;
  const [everyone, classes] = await Promise.all([parentEngagement(admin.schoolId), listClasses(admin.schoolId)]);
  const now = new Date().getTime();
  const filter = FILTERS.find((f) => f.key === sp.show) ?? FILTERS[0];
  const classId = classes.find((c) => String(c.id) === sp.class)?.id;
  const inClass = classId ? everyone.filter((p) => p.classIds.includes(classId)) : everyone;
  const list = inClass
    .filter(filter.match)
    .sort((a, b) => (a.followUp ? ORDER[a.followUp] : 9) - (b.followUp ? ORDER[b.followUp] : 9) || a.name.localeCompare(b.name));

  const count = (f: ParentFollowUp) => inClass.filter((p) => p.followUp === f).length;
  const active = inClass.filter((p) => p.lastSeenAt && now - Date.parse(p.lastSeenAt) < ENGAGEMENT_DAYS * 864e5).length;
  const href = (next: { show?: string; class?: number }) => {
    const q = new URLSearchParams();
    if (next.show && next.show !== "follow-up") q.set("show", next.show);
    if (next.class) q.set("class", String(next.class));
    const s = q.toString();
    return s ? `/admin/engagement?${s}` : "/admin/engagement";
  };

  const stats = [
    { label: `Signed in, last ${ENGAGEMENT_DAYS} days`, value: `${active} of ${inClass.length}`, icon: Users, tone: "text-emerald-600 bg-emerald-50", show: "all" },
    { label: "Never signed in", value: count("never"), icon: UserRoundX, tone: "text-rose-600 bg-rose-50", show: "never" },
    { label: `Not seen in ${ENGAGEMENT_DAYS}+ days`, value: count("inactive"), icon: Eye, tone: "text-amber-600 bg-amber-50", show: "inactive" },
    { label: "Rarely open posts", value: count("rarely"), icon: MailOpen, tone: "text-violet-600 bg-violet-50", show: "rarely" },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 lg:py-10">
      <Link href="/admin/people" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800 lg:hidden">
        <ArrowLeft className="h-4 w-4" /> People
      </Link>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Parent engagement</h1>
        <p className="mt-1 text-sm text-slate-500">
          Parents who haven&rsquo;t signed in or aren&rsquo;t opening posts, so you can follow up before something important is missed.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <Link key={s.label} href={href({ show: s.show, class: classId })} className="card flex items-center gap-3 p-4 transition hover:ring-brand-300">
            <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${s.tone}`}>
              <s.icon className="h-5 w-5" />
            </span>
            <span className="min-w-0">
              <span className="block text-xl font-semibold text-slate-900 tabular-nums">{s.value}</span>
              <span className="block text-xs leading-tight text-slate-500">{s.label}</span>
            </span>
          </Link>
        ))}
      </div>

      <section className="card min-w-0 overflow-hidden">
        <ScrollRow className="flex gap-1 border-b border-slate-100 p-2">
          {FILTERS.map((f) => {
            const n = inClass.filter(f.match).length;
            const on = f.key === filter.key;
            return (
              <Link
                key={f.key}
                href={href({ show: f.key, class: classId })}
                aria-current={on ? "page" : undefined}
                className={`rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap transition ${on ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}
              >
                {f.label} <span className={on ? "text-white/70" : "text-slate-400"}>{n}</span>
              </Link>
            );
          })}
        </ScrollRow>
        {classes.length > 1 && (
          <ScrollRow className="flex gap-1.5 border-b border-slate-100 px-3 py-2">
            {[{ id: undefined, name: "Every class" }, ...classes].map((c) => (
              <Link
                key={c.id ?? 0}
                href={href({ show: filter.key, class: c.id })}
                aria-current={c.id === classId ? "page" : undefined}
                className={`rounded-full px-3 py-1 text-xs font-medium whitespace-nowrap ring-1 ${
                  c.id === classId ? "bg-brand-600 text-white ring-brand-600" : "bg-white text-slate-600 ring-slate-200 hover:ring-slate-300"
                }`}
              >
                {c.name}
              </Link>
            ))}
          </ScrollRow>
        )}

        {list.length > 0 && (
          <div className="border-b border-slate-100 px-4 py-3">
            <EngagementActions emails={list.map((p) => p.email)} neverCount={list.filter((p) => p.followUp === "never").length} />
          </div>
        )}

        {list.length === 0 ? (
          <div className="flex flex-col items-center px-6 py-14 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
              <PartyPopper className="h-6 w-6" />
            </span>
            <p className="mt-4 font-medium text-slate-900">
              {inClass.length === 0 ? "No parents here yet" : filter.key === "all" ? "No parents here yet" : "Nobody to follow up with"}
            </p>
            <p className="mt-1 text-sm text-slate-500">
              {inClass.length === 0 ? "Add parents under People and they'll show up here." : "Every parent here is signing in and opening posts."}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100" aria-label="Parents">
            {list.map((p) => (
              <ParentRow key={p.id} p={p} now={now} />
            ))}
          </ul>
        )}
      </section>

      <p className="text-xs text-slate-500">
        &ldquo;Rarely open posts&rdquo; means opening under {Math.round(RARELY_OPENS * 100)}% of the posts they could see in the last {ENGAGEMENT_DAYS} days
        (at least 3). Opening a post from an email counts. Visits from before this page existed are estimated from what parents did, such as opening posts.
      </p>
    </div>
  );
}

function ParentRow({ p, now }: { p: ParentEngagement; now: number }) {
  const badge =
    p.followUp === "never"
      ? { text: "Never signed in", cls: "bg-rose-50 text-rose-700 ring-rose-200" }
      : p.followUp === "inactive"
        ? { text: `Not seen in ${ENGAGEMENT_DAYS}+ days`, cls: "bg-amber-50 text-amber-800 ring-amber-200" }
        : p.followUp === "rarely"
          ? { text: "Rarely opens posts", cls: "bg-violet-50 text-violet-700 ring-violet-200" }
          : { text: "Active", cls: "bg-emerald-50 text-emerald-700 ring-emerald-200" };

  const invite = p.followUp === "never"
    ? p.invitePending
      ? `Invite sent ${daysAgo(p.lastInviteAt!, now)}, not used yet`
      : p.lastInviteAt
        ? `Invite from ${daysAgo(p.lastInviteAt, now)} has expired`
        : "No invite sent"
    : null;

  return (
    <li className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <Avatar name={p.name} size="sm" />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-medium text-slate-900">{p.name}</span>
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${badge.cls}`}>{badge.text}</span>
          </div>
          <p className="mt-0.5 truncate text-xs text-slate-500">
            {p.children.length
              ? p.children.map((c) => `${c.name}${c.className ? ` (${c.className})` : ""}`).join(", ")
              : "No children linked"}
          </p>
          <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-600">
            <span>{invite ?? `Last seen ${daysAgo(p.lastSeenAt!, now)}`}</span>
            {p.recentPosts > 0 && <span>Opened {p.opened} of {p.recentPosts} recent posts</span>}
            {p.notify === "none" && (
              <span className="inline-flex items-center gap-1 text-amber-700">
                <BellOff className="h-3 w-3" /> Only gets permission requests by email
              </span>
            )}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2 pl-11 sm:pl-0">
        <a
          href={`mailto:${p.email}`}
          className="min-w-0 truncate rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
          title={`Email ${p.email}`}
        >
          {p.email}
        </a>
        {p.followUp === "never" && <PasswordLinkButton userId={p.id} name={p.name} label="Resend invite" />}
      </div>
    </li>
  );
}
