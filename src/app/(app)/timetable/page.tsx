import Link from "next/link";
import { BellRing, CalendarClock, FileSpreadsheet } from "lucide-react";
import { NOTICE_DELAY_MINUTES } from "@/lib/timetable-meta";
import { requireUser } from "@/lib/auth";
import { classesForUser, listClasses } from "@/lib/queries";
import {
  childrenWithClass, classTimetable, holidayToday, schoolNow, teacherTimetable, timetableStaff,
} from "@/lib/timetable";
import { Timetable, TimetablePicker } from "@/components/timetable";
import { ScrollRow } from "@/components/scroll-row";

export const metadata = { title: "Timetable" };

export default async function TimetablePage({ searchParams }: PageProps<"/timetable">) {
  const user = await requireUser();
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const now = schoolNow(user);
  const closed = await holidayToday(user);
  const common = { today: now.day, nowMins: now.mins, closed };

  if (user.role === "PARENT") {
    const kids = await childrenWithClass(user.id);
    if (!kids.length) {
      return (
        <Shell intro="Your child's school week.">
          <Empty>Your child isn&apos;t in a class yet, so there&apos;s no timetable to show. The school office can add them to one.</Empty>
        </Shell>
      );
    }
    const kid = kids.find((k) => String(k.id) === one(sp.student)) ?? kids[0];
    const periods = await classTimetable(user.schoolId, kid.classId);
    return (
      <Shell intro={kids.length > 1 ? "Your children's school week." : `${kid.name.split(" ")[0]}'s school week, ${kid.className}.`}>
        {kids.length > 1 && (
          <ScrollRow className="mt-6">
            <div className="flex gap-2">
              {kids.map((k) => {
                const on = k.id === kid.id;
                return (
                  <Link
                    key={k.id}
                    href={`/timetable?student=${k.id}`}
                    aria-current={on ? "page" : undefined}
                    className={`rounded-full px-3.5 py-1.5 text-sm font-medium whitespace-nowrap transition ${
                      on ? "bg-brand-600 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    {k.name.split(" ")[0]} · {k.className}
                  </Link>
                );
              })}
            </div>
          </ScrollRow>
        )}
        {periods.length ? (
          <Timetable periods={periods} show="teacher" {...common} />
        ) : (
          <Empty>{kid.className}&apos;s timetable hasn&apos;t been added yet. You&apos;ll see it here once the school adds it.</Empty>
        )}
      </Shell>
    );
  }

  // Staff: any class's timetable, or any teacher's. Teachers start on their own week; admins on the first class.
  const admin = user.role === "ADMIN";
  const [classes, staff, mine] = await Promise.all([listClasses(user.schoolId), timetableStaff(user.schoolId), classesForUser(user)]);
  const classParam = classes.find((c) => String(c.id) === one(sp.class));
  const teacherParam = staff.find((s) => String(s.id) === one(sp.teacher));
  const view: { kind: "class"; id: number; name: string } | { kind: "teacher"; id: number; name: string } | null =
    classParam ? { kind: "class", ...classParam }
    : teacherParam ? { kind: "teacher", id: teacherParam.id, name: teacherParam.name }
    : !admin ? { kind: "teacher", id: user.id, name: user.name }
    : classes[0] ? { kind: "class", ...classes[0] }
    : null;

  // Teachers see their own classes first in the list.
  const mineIds = new Set(mine.map((c) => c.id));
  const classOptions = admin ? classes : [...classes.filter((c) => mineIds.has(c.id)), ...classes.filter((c) => !mineIds.has(c.id))];
  const teacherOptions = staff;
  const own = view?.kind === "teacher" && view.id === user.id;

  if (!view) {
    return (
      <Shell intro="Each class's week, period by period.">
        <Empty>
          Add a class first, then come back to set its timetable.{" "}
          <Link href="/admin/classes" className="font-medium text-brand-700 hover:underline">Go to Classes</Link>
        </Empty>
      </Shell>
    );
  }

  const picker = (
    <TimetablePicker
      classes={classOptions}
      teachers={teacherOptions.map((t) => (t.id === user.id ? { id: t.id, name: `${t.name} (you)` } : { id: t.id, name: t.name }))}
      value={`${view.kind}=${view.id}`}
    />
  );
  const periods = view.kind === "class" ? await classTimetable(user.schoolId, view.id) : await teacherTimetable(user.schoolId, view.id);
  // Admins change any class's timetable; teachers the classes they teach.
  const editing = view.kind === "class" && (admin || mineIds.has(view.id));
  const canImport = admin || mineIds.size > 0;
  const intro = own
    ? `Your teaching week, across all your classes.${mineIds.size ? " To change a class's timetable, choose it under Showing." : ""}`
    : view.kind === "class"
      ? `${view.name}'s week.${editing ? " Select a period to change or remove it." : ""}`
      : `${view.name}'s teaching week.`;

  return (
    <Shell intro={intro} action={canImport ? <ImportLink /> : null}>
      {periods.length || editing ? (
        <>
        <Timetable
          toolbar={picker}
          periods={periods}
          show={view.kind === "class" ? "teacher" : "class"}
          {...common}
          edit={editing ? { classId: view.id, className: view.name, staff: staff.map(({ id, name }) => ({ id, name })) } : undefined}
        />
        {editing && (
          <p className="mt-6 flex items-start gap-2 text-xs text-slate-500">
            <BellRing className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
            {view.name}&apos;s teachers and parents are told about changes {NOTICE_DELAY_MINUTES} minutes after the last edit, in one message.
          </p>
        )}
        </>
      ) : (
        <>
        <div className="mt-6">{picker}</div>
        <Empty>
          {own
            ? "No periods are assigned to you yet. They appear here when the school office adds you to a class's timetable."
            : view.kind === "class"
              ? `${view.name}'s timetable hasn't been added yet.`
              : `${view.name} has no periods in the timetable yet.`}
        </Empty>
        </>
      )}
    </Shell>
  );
}

function Shell({ intro, action, children }: { intro: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-10">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 tabIndex={-1} className="text-2xl font-semibold tracking-tight text-slate-900 outline-none">Timetable</h1>
          <p className="mt-1 text-sm text-slate-500">{intro}</p>
        </div>
        {action}
      </div>
      {children}
    </div>
  );
}

function ImportLink() {
  return (
    <Link href="/timetable/import" className="btn-ghost shrink-0 ring-1 ring-slate-200">
      <FileSpreadsheet className="h-4 w-4" aria-hidden /> Import from a spreadsheet
    </Link>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="card mt-6 flex flex-col items-center px-6 py-12 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
        <CalendarClock className="h-6 w-6" aria-hidden />
      </span>
      <p className="mt-4 max-w-md text-sm text-slate-600">{children}</p>
    </div>
  );
}
