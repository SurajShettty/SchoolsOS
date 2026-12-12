/**
 * Loading placeholders shaped like the pages they stand in for, so nothing jumps when the
 * real content arrives. Shown by each route's loading.tsx while its data loads.
 * The pulse stops for people who ask for reduced motion.
 */

export function Bone({ className = "" }: { className?: string }) {
  // Default corners only when the caller doesn't set its own (two rounded-* classes would fight).
  const corners = /(^|\s)rounded/.test(className) ? "" : "rounded-md ";
  return <div aria-hidden className={`${corners}bg-slate-200/70 motion-safe:animate-pulse ${className}`} />;
}

/** Announces loading once to screen readers; everything inside is decoration. */
export function Loading({ label = "Loading", className = "", children }: { label?: string; className?: string; children: React.ReactNode }) {
  return (
    <div role="status" aria-live="polite" aria-busy="true" className={className}>
      <span className="sr-only">{label}…</span>
      {children}
    </div>
  );
}

const WIDTH = {
  "2xl": "max-w-2xl",
  "3xl": "max-w-3xl",
  "5xl": "max-w-5xl",
  "6xl": "max-w-6xl",
} as const;
export type PageWidth = keyof typeof WIDTH;

function Page({ width, label, children }: { width: PageWidth; label?: string; children: React.ReactNode }) {
  return (
    <Loading label={label} className={`mx-auto ${WIDTH[width]} px-4 py-6 sm:px-6 lg:py-10`}>
      {children}
    </Loading>
  );
}

function Header({ action = false }: { action?: boolean }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="space-y-2.5">
        <Bone className="h-7 w-44" />
        <Bone className="h-4 w-64 max-w-[70vw]" />
      </div>
      {action && <Bone className="h-10 w-36 rounded-xl" />}
    </div>
  );
}

function Row({ avatar = true }: { avatar?: boolean }) {
  return (
    <div className="flex items-center gap-3 py-3.5">
      {avatar && <Bone className="h-10 w-10 shrink-0 rounded-full" />}
      <div className="min-w-0 flex-1 space-y-2">
        <Bone className="h-4 w-2/5" />
        <Bone className="h-3 w-3/5" />
      </div>
      <Bone className="hidden h-8 w-20 shrink-0 rounded-lg sm:block" />
    </div>
  );
}

function PostCard({ image = false }: { image?: boolean }) {
  return (
    <div className="card p-5">
      <div className="flex items-center gap-3">
        <Bone className="h-10 w-10 shrink-0 rounded-full" />
        <div className="flex-1 space-y-2">
          <Bone className="h-4 w-36" />
          <Bone className="h-3 w-24" />
        </div>
      </div>
      <div className="mt-4 space-y-2.5">
        <Bone className="h-5 w-3/5" />
        <Bone className="h-3.5 w-full" />
        <Bone className="h-3.5 w-11/12" />
        <Bone className="h-3.5 w-2/3" />
      </div>
      {image && <Bone className="mt-4 h-52 w-full rounded-xl" />}
      <div className="mt-5 flex gap-3 border-t border-slate-100 pt-4">
        <Bone className="h-8 w-20 rounded-lg" />
        <Bone className="h-8 w-24 rounded-lg" />
      </div>
    </div>
  );
}

/** The feed: composer, posts, and the side rail on wide screens. */
export function FeedSkeleton() {
  return (
    <Loading label="Loading the feed" className="mx-auto grid max-w-6xl gap-8 px-4 py-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_300px] lg:py-10">
      <div className="min-w-0 space-y-4">
        <div className="card flex items-center gap-3 p-4">
          <Bone className="h-10 w-10 shrink-0 rounded-full" />
          <Bone className="h-10 flex-1 rounded-xl" />
        </div>
        <PostCard image />
        <PostCard />
        <PostCard />
      </div>
      <div className="hidden space-y-4 lg:block">
        {[0, 1].map((i) => (
          <div key={i} className="card space-y-3 p-5">
            <Bone className="h-4 w-28" />
            <Bone className="h-3.5 w-full" />
            <Bone className="h-3.5 w-4/5" />
            <Bone className="h-3.5 w-3/5" />
          </div>
        ))}
      </div>
    </Loading>
  );
}

function Tiles() {
  return (
    <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 md:gap-4 lg:grid-cols-6">
      <div className="card col-span-2 space-y-3 p-5">
        <Bone className="h-4 w-28" />
        <Bone className="h-12 w-24" />
        <Bone className="h-3 w-4/5" />
      </div>
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="card min-w-0 space-y-3 p-5">
          <Bone className="h-4 w-20" />
          <Bone className="h-8 w-14" />
          <Bone className="h-3 w-full" />
        </div>
      ))}
    </div>
  );
}

const BARS = [30, 45, 25, 60, 40, 70, 55, 35, 65, 50, 80, 45];

function ChartPanel() {
  return (
    <div className="card min-w-0 p-5">
      <Bone className="h-5 w-36" />
      <Bone className="mt-2 h-3 w-3/4" />
      {/* Same height as the chart: 200px. */}
      <div className="mt-4 flex h-[200px] items-end gap-1.5 border-b border-slate-100 pb-6 pl-8">
        {BARS.map((h, i) => (
          <div key={i} className="flex h-full flex-1 items-end">
            <div className="w-full" style={{ height: `${h}%` }}>
              <Bone className="h-full w-full rounded-t-[4px]" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function TablePanel({ rows = 5 }: { rows?: number }) {
  return (
    <div className="card min-w-0 p-5">
      <Bone className="h-5 w-28" />
      <Bone className="mt-2 h-3 w-60 max-w-full" />
      <div className="mt-5 divide-y divide-slate-100">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center gap-4 py-3">
            <div className="w-1/4 space-y-1.5">
              <Bone className="h-4 w-full" />
              <Bone className="h-3 w-2/3" />
            </div>
            <Bone className="h-2 flex-1 rounded-full" />
            <Bone className="hidden h-4 w-10 sm:block" />
            <Bone className="hidden h-4 w-10 sm:block" />
            <Bone className="h-4 w-16" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Staff dashboard and the platform's all-schools page. */
export function DashboardSkeleton({ label = "Loading the dashboard" }: { label?: string }) {
  return (
    <Page width="6xl" label={label}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2.5">
          <Bone className="h-7 w-40" />
          <Bone className="h-4 w-56" />
        </div>
        <Bone className="h-11 w-64 rounded-xl" />
      </div>
      <Tiles />
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <ChartPanel />
        <ChartPanel />
      </div>
      <div className="mt-4">
        <TablePanel />
      </div>
    </Page>
  );
}

/** One school on the platform pages. */
export function SchoolSkeleton() {
  return (
    <Page width="6xl" label="Loading the school">
      <Bone className="h-4 w-24" />
      <div className="mt-4 space-y-2.5">
        <Bone className="h-7 w-64 max-w-full" />
        <Bone className="h-4 w-80 max-w-full" />
      </div>
      <Tiles />
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <ChartPanel />
        <ChartPanel />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="card space-y-3 p-5">
            <Bone className="h-5 w-32" />
            <Bone className="h-3.5 w-full" />
            <Bone className="h-3.5 w-4/5" />
            <Bone className="h-3.5 w-3/5" />
          </div>
        ))}
      </div>
    </Page>
  );
}

/** A title, optional filters, and a card of rows: people, students, classes, events, absences. */
export function ListSkeleton({
  width = "6xl", label, rows = 6, filters = false, action = false, avatar = true,
}: { width?: PageWidth; label?: string; rows?: number; filters?: boolean; action?: boolean; avatar?: boolean }) {
  return (
    <Page width={width} label={label}>
      <Header action={action} />
      {filters && (
        <div className="mt-6 flex flex-wrap gap-2">
          <Bone className="h-10 w-64 max-w-full rounded-xl" />
          <Bone className="h-10 w-40 rounded-xl" />
        </div>
      )}
      <div className="card mt-6 divide-y divide-slate-100 px-5">
        {Array.from({ length: rows }, (_, i) => (
          <Row key={i} avatar={avatar} />
        ))}
      </div>
    </Page>
  );
}

/** Cards of labelled fields: settings, new meeting. */
export function FormSkeleton({ width = "2xl", label, cards = 3 }: { width?: PageWidth; label?: string; cards?: number }) {
  return (
    <Page width={width} label={label}>
      <Header />
      <div className="mt-6 space-y-6">
        {Array.from({ length: cards }, (_, i) => (
          <div key={i} className="card space-y-5 p-6">
            <Bone className="h-5 w-40" />
            {[0, 1].map((j) => (
              <div key={j} className="space-y-2">
                <Bone className="h-3.5 w-24" />
                <Bone className="h-11 w-full rounded-xl" />
              </div>
            ))}
            <Bone className="h-10 w-28 rounded-xl" />
          </div>
        ))}
      </div>
    </Page>
  );
}

/** One post with its comments. */
export function PostSkeleton() {
  return (
    <Page width="2xl" label="Loading the post">
      <Bone className="h-4 w-24" />
      <div className="mt-4">
        <PostCard image />
      </div>
      <div className="card mt-4 space-y-4 p-5">
        {[0, 1].map((i) => (
          <div key={i} className="flex gap-3">
            <Bone className="h-8 w-8 shrink-0 rounded-full" />
            <div className="flex-1 space-y-2">
              <Bone className="h-3.5 w-28" />
              <Bone className="h-3.5 w-4/5" />
            </div>
          </div>
        ))}
      </div>
    </Page>
  );
}

/** A meeting with its time slots. */
export function MeetingSkeleton() {
  return (
    <Page width="3xl" label="Loading the meeting">
      <Header />
      <div className="card mt-6 p-5">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <Bone key={i} className="h-14 rounded-xl" />
          ))}
        </div>
      </div>
    </Page>
  );
}

/** A message thread: header, bubbles both ways, and the reply box. */
export function ThreadSkeleton() {
  const bubbles: [boolean, string][] = [
    [false, "w-2/3"], [true, "w-1/2"], [false, "w-3/5"], [true, "w-2/5"], [false, "w-1/2"],
  ];
  return (
    <Loading label="Loading the conversation" className="flex h-full min-h-[60vh] flex-col">
      <div className="flex items-center gap-3 border-b border-slate-100 p-4">
        <Bone className="h-10 w-10 shrink-0 rounded-full" />
        <div className="space-y-2">
          <Bone className="h-4 w-36" />
          <Bone className="h-3 w-24" />
        </div>
      </div>
      <div className="flex-1 space-y-4 p-4">
        {bubbles.map(([mine, w], i) => (
          <div key={i} className={`flex ${mine ? "justify-end" : ""}`}>
            <Bone className={`h-12 ${w} rounded-2xl ${mine ? "bg-brand-100/80" : ""}`} />
          </div>
        ))}
      </div>
      <div className="border-t border-slate-100 p-4">
        <Bone className="h-11 w-full rounded-xl" />
      </div>
    </Loading>
  );
}

/** Timetable: a week of columns on wide screens, day tabs and a list on phones. */
export function TimetableSkeleton() {
  return (
    <Page width="6xl" label="Loading the timetable">
      <Header action />
      <Bone className="mt-6 h-10 w-64 max-w-full rounded-xl" />
      <div className="mt-6 flex gap-2 md:hidden">
        {Array.from({ length: 5 }, (_, i) => <Bone key={i} className="h-12 flex-1 rounded-xl" />)}
      </div>
      <div className="mt-4 space-y-2 md:hidden">
        {Array.from({ length: 5 }, (_, i) => <Bone key={i} className="h-16 w-full rounded-xl" />)}
      </div>
      <div className="mt-6 hidden grid-cols-5 gap-3 md:grid">
        {Array.from({ length: 5 }, (_, d) => (
          <div key={d} className="space-y-2">
            <Bone className="h-5 w-12" />
            {Array.from({ length: 6 }, (_, i) => <Bone key={i} className="h-20 w-full rounded-xl" />)}
          </div>
        ))}
      </div>
    </Page>
  );
}
