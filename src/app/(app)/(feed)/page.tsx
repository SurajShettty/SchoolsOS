import Link from "next/link";
import { Inbox, UserRoundX } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { after } from "next/server";
import { classesForUser, getFeed, postableClasses, receiptCounts, scheduledPosts, setupProgress, type PostType } from "@/lib/queries";
import { GetStarted } from "@/components/get-started";
import { InstallBanner } from "@/components/pwa";
import { PushPrompt } from "@/components/push";
import { pushPublicKey } from "@/lib/push";
import { ScrollRow } from "@/components/scroll-row";
import { publishDuePosts } from "@/lib/publish";
import { sendTimetableNotices } from "@/lib/timetable-notify";
import { sendMeetingReminders } from "@/lib/meeting-notify";
import { parentMeetingCards } from "@/lib/meetings";
import { MeetingCard } from "@/components/meeting-card";
import { eventParts } from "@/lib/format";
import { ScheduledPosts } from "@/components/scheduled-posts";
import { Composer } from "@/components/composer";
import { PostCard } from "@/components/post-card";
import { PendingConsentCard, RightRail } from "@/components/right-rail";
import { ReadTracker } from "@/components/read-tracker";
import { appUrl } from "@/lib/email";

const TABS: { label: string; type?: PostType }[] = [
  { label: "All" },
  { label: "Announcements", type: "ANNOUNCEMENT" },
  { label: "Events", type: "EVENT" },
  { label: "Polls", type: "POLL" },
  { label: "Updates", type: "UPDATE" },
];

export default async function FeedPage({ searchParams }: PageProps<"/">) {
  const user = await requireUser();
  const sp = await searchParams;
  const type = TABS.find((t) => t.type === sp.type)?.type;
  const classes = await classesForUser(user);
  const classId = classes.find((c) => String(c.id) === sp.class)?.id;

  const [posts, postable, scheduled, progress, meetings] = await Promise.all([
    getFeed(user, { type, classId }),
    postableClasses(user),
    scheduledPosts(user),
    user.role === "ADMIN" ? setupProgress(user.schoolId) : null,
    parentMeetingCards(user),
  ]);
  const canPost = user.role !== "PARENT";
  const now = new Date().getTime();
  // Read receipts: admins see them on every post, teachers on their own.
  const receipts = await receiptCounts(
    posts.filter((p) => user.role === "ADMIN" || p.author.id === user.id).map((p) => p.id),
  );

  const href = (next: { type?: string; class?: number }) => {
    const q = new URLSearchParams();
    if (next.type) q.set("type", next.type);
    if (next.class) q.set("class", String(next.class));
    const s = q.toString();
    return s ? `/?${s}` : "/";
  };

  const firstName = user.name.split(" ")[0];
  const baseUrl = await appUrl();
  // Backstop for hosts without the minute timer: send any due scheduled-post emails.
  after(() => publishDuePosts(baseUrl).catch((e) => console.error(e)));
  after(() => sendMeetingReminders(baseUrl).catch((e) => console.error(e)));
  after(() => sendTimetableNotices(baseUrl).catch((e) => console.error(e)));

  return (
    <div className="mx-auto grid max-w-6xl gap-8 px-4 py-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_300px] lg:py-10">
      <ReadTracker />
      <main className="min-w-0 space-y-5">
        <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
          <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Hi, {firstName} 👋</h1>
          <p className="mt-1 text-sm text-slate-500">
            {user.role === "PARENT"
              ? "Here's what's happening at school and in your children's classes."
              : `What's new at ${user.schoolName}.`}
          </p>
          </div>
          {user.role === "PARENT" && (
            <Link href="/absences" className="btn shrink-0 bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50">
              <UserRoundX className="h-4 w-4 text-rose-600" /> Report an absence
            </Link>
          )}
        </div>

        <InstallBanner />
        <PushPrompt publicKey={pushPublicKey()} userId={user.id} />

        {/* Phones and tablets have no side column: show slips awaiting an answer up top. */}
        {user.role === "PARENT" && (
          <div className="lg:hidden">
            <PendingConsentCard parentId={user.id} />
          </div>
        )}

        {meetings.map((m) => (
          <MeetingCard key={m.id} meeting={m} now={now} timeZone={user.schoolTimeZone} viewer="parent" />
        ))}

        {progress && <GetStarted progress={progress} schoolName={user.schoolName} welcome={sp.welcome === "1"} />}

        {canPost && <Composer userName={user.name} isAdmin={user.role === "ADMIN"} classes={postable} />}

        {scheduled.length > 0 && (
          <ScheduledPosts
            viewerId={user.id}
            posts={scheduled.map((p) => {
              const d = eventParts(p.publishAt, p.timeZone);
              return { ...p, when: `${d.full}, ${d.time}` };
            })}
          />
        )}

        <div className="space-y-3">
          <ScrollRow className="flex gap-1 rounded-xl bg-slate-200/50 p-1">
            {TABS.map((t) => {
              const active = t.type === type;
              return (
                <Link
                  key={t.label}
                  href={href({ type: t.type, class: classId })}
                  aria-current={active ? "page" : undefined}
                  className={`flex-1 rounded-lg px-3 py-1.5 text-center text-sm font-medium whitespace-nowrap transition sm:px-3 ${
                    active ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {t.label}
                </Link>
              );
            })}
          </ScrollRow>

          {classes.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <Chip href={href({ type })} active={!classId}>Everything</Chip>
              {classes.map((c) => (
                <Chip key={c.id} href={href({ type, class: c.id })} active={c.id === classId}>
                  {c.name}
                </Chip>
              ))}
            </div>
          )}
        </div>

        {posts.length === 0 ? (
          <div className="card flex flex-col items-center px-6 py-16 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
              <Inbox className="h-6 w-6" />
            </span>
            <p className="mt-4 font-medium text-slate-900">Nothing here yet</p>
            <p className="mt-1 text-sm text-slate-500">
              {canPost ? "Be the first to share something." : "New posts from your school will appear here."}
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {posts.map((p) => (
              <PostCard key={p.id} post={p} viewer={user} receipt={receipts.get(p.id)} baseUrl={baseUrl} />
            ))}
          </div>
        )}
      </main>

      <div className="hidden lg:block">
        <div className="sticky top-10">
          <RightRail user={user} />
        </div>
      </div>
    </div>
  );
}

function Chip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className={`rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset transition ${
        active ? "bg-brand-600 text-white ring-brand-600" : "bg-white text-slate-600 ring-slate-200 hover:ring-slate-300"
      }`}
    >
      {children}
    </Link>
  );
}
