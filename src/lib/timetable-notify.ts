import "server-only";
import type postgres from "postgres";
import { sql } from "./db";
import { noticeEmail, sendEmails, type EmailMessage } from "./email";
import { sendPush, type PushPayload } from "./push";
import { describeChanges, NOTICE_DELAY_MINUTES, type SnapPeriod } from "./timetable-meta";

type Db = postgres.Sql | postgres.TransactionSql;

/** A class's periods as remembered for notices, in week order. */
export async function snapshotOf(db: Db, classId: number): Promise<SnapPeriod[]> {
  return Array.from(await db<SnapPeriod[]>`
    select tp.day, to_char(tp.starts_at, 'HH24:MI') as start, to_char(tp.ends_at, 'HH24:MI') as end, tp.subject,
           tp.teacher_id as "teacherId", u.name as "teacherName", tp.room
    from timetable_periods tp left join users u on u.id = tp.teacher_id
    where tp.class_id = ${classId} order by tp.day, tp.starts_at`);
}

/**
 * Record that `userId` is about to change a class's timetable. Call inside the writing transaction,
 * before the change: the first time, it remembers the timetable as it was, to compare against later.
 */
export async function noteChange(tx: postgres.TransactionSql, schoolId: number, classId: number, userId: number) {
  const [row] = await tx`select 1 from timetable_notices where class_id = ${classId}`;
  if (!row) {
    const before = await snapshotOf(tx, classId);
    await tx`insert into timetable_notices (class_id, school_id, snapshot, changed_at, changed_by)
             values (${classId}, ${schoolId}, ${tx.json(before)}, now(), ${[userId]}::int[])
             on conflict (class_id) do nothing`;
  }
  await tx`update timetable_notices set
             changed_by = case when changed_at is null then ${[userId]}::int[]
                               else (select array_agg(distinct x) from unnest(changed_by || ${userId}::int) x) end,
             changed_at = now()
           where class_id = ${classId}`;
}

type Recipient = { id: number; name: string; email: string; role: string; notify: string; children: string[]; childId: number | null };

const firstName = (n: string) => n.split(" ")[0];
const names = (n: string[]) => (n.length <= 1 ? (n[0] ?? "") : `${n.slice(0, -1).join(", ")} and ${n[n.length - 1]}`);
const MAX_LINES = 8;

/**
 * Tell teachers and parents about timetable changes that have settled (no edits for a few minutes).
 * Safe to call often and from several places: each class's notice is claimed once.
 * Returns how many classes were announced.
 */
export async function sendTimetableNotices(baseUrl: string): Promise<number> {
  let sent = 0;
  for (;;) {
    // Claim one due class at a time; its new snapshot is taken in the same transaction.
    const claimed = await sql.begin(async (tx) => {
      const [n] = await tx<{ classId: number; schoolId: number; snapshot: SnapPeriod[]; changedBy: number[]; className: string; schoolName: string; first: boolean }[]>`
        select tn.class_id as "classId", tn.school_id as "schoolId", tn.snapshot, tn.changed_by as "changedBy",
               c.name as "className", s.name as "schoolName", tn.notified_at is null and jsonb_array_length(tn.snapshot) = 0 as first
        from timetable_notices tn join classes c on c.id = tn.class_id join schools s on s.id = tn.school_id
        where tn.changed_at is not null and tn.changed_at <= now() - make_interval(mins => ${NOTICE_DELAY_MINUTES})
        order by tn.changed_at limit 1 for update of tn skip locked`;
      if (!n) return null;
      const now = await snapshotOf(tx, n.classId);
      await tx`update timetable_notices set snapshot = ${tx.json(now)}, changed_at = null, changed_by = '{}', notified_at = now()
               where class_id = ${n.classId}`;
      return { ...n, now };
    });
    if (!claimed) return sent;
    try {
      const changes = describeChanges(claimed.snapshot, claimed.now);
      if (changes.length === 0) continue; // edited and put back: nothing to say
      await announce(claimed, changes, baseUrl);
      sent++;
    } catch (e) {
      console.error("Timetable notice failed", e);
    }
  }
}

async function announce(
  n: { classId: number; schoolId: number; className: string; schoolName: string; changedBy: number[]; snapshot: SnapPeriod[]; now: SnapPeriod[] },
  changes: string[],
  baseUrl: string,
) {
  // Parents of children in the class, the class's teachers, and anyone teaching a period there before or after.
  const teacherIds = [...new Set([...n.snapshot, ...n.now].map((p) => p.teacherId).filter((x): x is number => x !== null))];
  const rows = await sql<Recipient[]>`
    select u.id, u.name, u.email, u.role, u.notify, coalesce(array_agg(s.name order by s.name) filter (where s.id is not null), '{}') as children,
           min(s.id) as "childId"
    from users u
    left join parent_students ps on ps.parent_id = u.id
    left join students s on s.id = ps.student_id and s.class_id = ${n.classId}
    where u.school_id = ${n.schoolId}
      and (s.id is not null
           or u.id in (select teacher_id from teacher_classes where class_id = ${n.classId})
           or u.id = any(${teacherIds}::int[]))
      and not (u.id = any(${n.changedBy}::int[]))
      and u.notify <> 'none'
    group by u.id`;
  if (!rows.length) return;

  const cleared = n.now.length === 0;
  const first = n.snapshot.length === 0;
  const shown = changes.slice(0, MAX_LINES - 1);
  const more = changes.length - shown.length;
  const lines = more > 0 ? [...shown, `…and ${more} more ${more === 1 ? "change" : "changes"}`] : changes;
  const headline = cleared ? `${n.className}'s timetable has been cleared` : first ? `${n.className}'s timetable is ready` : `${n.className}'s timetable has changed`;

  const emails: EmailMessage[] = [];
  const pushes: { userId: number; payload: PushPayload }[] = [];
  for (const r of rows) {
    const parent = r.role === "PARENT";
    const path = parent && r.childId ? `/timetable?student=${r.childId}` : `/timetable?class=${n.classId}`;
    const whose = parent ? `${names(r.children.map(firstName))}'s class, ${n.className}` : n.className;
    const intro = cleared
      ? `The timetable for ${whose} has been cleared. It will show again once the school adds it.`
      : first
        ? `The timetable for ${whose} is now in SchoolsOS: every period, with its teacher and room.`
        : `The timetable for ${whose} has changed:`;
    emails.push(noticeEmail({
      to: r.email, kind: "timetable", schoolId: n.schoolId, schoolName: n.schoolName,
      subject: headline,
      heading: headline,
      paragraphs: [`Hi ${firstName(r.name)},`, intro],
      highlight: cleared || first ? undefined : lines,
      button: { label: "See the timetable", url: `${baseUrl}${path}` },
      footer: parent ? "You get this because your child is in this class." : "You get this because you teach this class.",
    }));
    pushes.push({
      userId: r.id,
      payload: { title: headline, body: cleared || first ? "Tap to see the week." : lines.slice(0, 2).join(" · "), url: path, tag: `timetable-${n.classId}` },
    });
  }
  await Promise.all([sendEmails(emails), sendPush(pushes)]);
}
