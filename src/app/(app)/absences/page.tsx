import { CalendarCheck2, UserRoundX } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { absencesFor, historyStart, type AbsenceView } from "@/lib/absences";
import { dayIn } from "@/lib/absence-meta";
import { childrenOf } from "@/lib/queries";
import { AbsenceCard, ReportAbsenceForm } from "@/components/absences";

export const metadata = { title: "Absences" };

export default async function AbsencesPage() {
  const user = await requireUser();
  const today = dayIn(user.schoolTimeZone);
  const all = await absencesFor(user, historyStart(today));
  const todayLong = new Date(`${today}T00:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC", weekday: "long", month: "long", day: "numeric",
  });

  const current = all.filter((a) => a.startDate <= today && a.endDate >= today);
  const upcoming = all.filter((a) => a.startDate > today);
  const earlier = all.filter((a) => a.endDate < today).reverse();

  if (user.role === "PARENT") {
    const kids = await childrenOf(user.id);
    const open = [...current, ...upcoming];
    return (
      <div className="mx-auto max-w-2xl space-y-6 px-4 py-6 sm:px-6 lg:py-10">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Absences</h1>
          <p className="mt-1 text-sm text-slate-500">Let school know when your child is away, late or leaving early.</p>
        </div>
        {kids.length === 0 ? (
          <Empty title="No children linked yet" text="Ask the school office to link your child to your account, then you can report absences here." />
        ) : (
          <ReportAbsenceForm kids={kids} today={today} />
        )}
        <Section title="Today and coming up" items={open} today={today} timeZone={user.schoolTimeZone} viewer="parent" />
        <Section title="Earlier" items={earlier} today={today} timeZone={user.schoolTimeZone} viewer="parent" muted />
      </div>
    );
  }

  // Staff: today first, grouped by class.
  const byClass = new Map<string, AbsenceView[]>();
  for (const a of current) byClass.set(a.className ?? "No class", [...(byClass.get(a.className ?? "No class") ?? []), a]);
  const unseen = current.filter((a) => !a.seenBy).length;

  return (
    <div className="mx-auto max-w-3xl space-y-8 px-4 py-6 sm:px-6 lg:py-10">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Absences</h1>
        <p className="mt-1 text-sm text-slate-500">
          {user.role === "ADMIN" ? "Reported by parents across the school." : "Reported by parents in your classes."}
        </p>
      </div>

      <section aria-labelledby="today-heading">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h2 id="today-heading" className="font-semibold text-slate-900">Today · {todayLong}</h2>
          <p className="text-sm text-slate-500">
            {current.length === 0
              ? "No one reported away."
              : `${current.length} ${current.length === 1 ? "child" : "children"}${unseen ? `, ${unseen} not marked seen` : ""}`}
          </p>
        </div>
        {current.length === 0 ? (
          <Empty icon="check" title="Everyone's expected in" text="When a parent reports their child away, late or leaving early, it shows up here and you're notified." />
        ) : (
          [...byClass].map(([cls, items]) => (
            <div key={cls} className="mt-4">
              {byClass.size > 1 && <h3 className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">{cls}</h3>}
              <ul className="space-y-3">
                {items.map((a) => (
                  <AbsenceCard key={a.id} absence={a} today={today} timeZone={user.schoolTimeZone} viewer="staff" />
                ))}
              </ul>
            </div>
          ))
        )}
      </section>

      <Section title="Coming up" items={upcoming} today={today} timeZone={user.schoolTimeZone} viewer="staff" />
      <Section title="Earlier (last 30 days)" items={earlier} today={today} timeZone={user.schoolTimeZone} viewer="staff" muted />
    </div>
  );
}

function Section(props: {
  title: string; items: AbsenceView[]; today: string; timeZone: string; viewer: "parent" | "staff"; muted?: boolean;
}) {
  if (!props.items.length) return null;
  return (
    <section aria-label={props.title}>
      <h2 className="text-sm font-semibold text-slate-500">{props.title}</h2>
      <ul className={`mt-3 space-y-3 ${props.muted ? "opacity-75" : ""}`}>
        {props.items.map((a) => (
          <AbsenceCard key={a.id} absence={a} today={props.today} timeZone={props.timeZone} viewer={props.viewer} />
        ))}
      </ul>
    </section>
  );
}

function Empty({ title, text, icon }: { title: string; text: string; icon?: "check" }) {
  const Icon = icon === "check" ? CalendarCheck2 : UserRoundX;
  return (
    <div className="card mt-4 flex flex-col items-center px-6 py-10 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
        <Icon className="h-6 w-6" />
      </span>
      <p className="mt-4 font-medium text-slate-900">{title}</p>
      <p className="mt-1 max-w-sm text-sm text-slate-500">{text}</p>
    </div>
  );
}
