import "server-only";
import { db } from "./db";
import type { CurrentUser, Role } from "./auth";

export type PostType = "UPDATE" | "ANNOUNCEMENT" | "EVENT";

export type ClassRow = { id: number; name: string };

export type CommentView = {
  id: number;
  body: string;
  createdAt: string;
  author: { id: number; name: string; role: Role };
};

export type PostView = {
  id: number;
  type: PostType;
  title: string | null;
  body: string;
  image: string | null;
  eventAt: string | null;
  eventLocation: string | null;
  pinned: boolean;
  createdAt: string;
  author: { id: number; name: string; role: Role; title: string | null };
  classId: number | null;
  className: string | null;
  likeCount: number;
  likedByMe: boolean;
  comments: CommentView[];
};

type Row = Record<string, string | number | null>;

/** Class ids whose posts this user can see; null means every class (admins). */
export function visibleClassIds(user: CurrentUser): number[] | null {
  if (user.role === "ADMIN") return null;
  const rows =
    user.role === "TEACHER"
      ? db.prepare("SELECT class_id AS id FROM teacher_classes WHERE teacher_id = ?").all(user.id)
      : db
          .prepare(
            `SELECT DISTINCT st.class_id AS id FROM parent_students ps
             JOIN students st ON st.id = ps.student_id
             WHERE ps.parent_id = ? AND st.class_id IS NOT NULL`,
          )
          .all(user.id);
  return (rows as Row[]).map((r) => Number(r.id));
}

/** SQL fragment + params restricting `p` (posts) to what this user may see. */
function visibilityClause(user: CurrentUser): { sql: string; params: number[] } {
  const ids = visibleClassIds(user);
  if (ids === null) return { sql: "p.school_id = ?", params: [user.schoolId] };
  const placeholders = ids.map(() => "?").join(",");
  return {
    sql: `p.school_id = ? AND (p.class_id IS NULL${ids.length ? ` OR p.class_id IN (${placeholders})` : ""})`,
    params: [user.schoolId, ...ids],
  };
}

export function canSeePost(user: CurrentUser, postId: number): boolean {
  const v = visibilityClause(user);
  return !!db.prepare(`SELECT 1 FROM posts p WHERE p.id = ? AND ${v.sql}`).get(postId, ...v.params);
}

/** Classes shown as feed filters for this user. */
export function classesForUser(user: CurrentUser): ClassRow[] {
  const ids = visibleClassIds(user);
  const rows =
    ids === null
      ? db.prepare("SELECT id, name FROM classes WHERE school_id = ? ORDER BY name").all(user.schoolId)
      : ids.length
        ? db
            .prepare(`SELECT id, name FROM classes WHERE id IN (${ids.map(() => "?").join(",")}) ORDER BY name`)
            .all(...ids)
        : [];
  return (rows as Row[]).map((r) => ({ id: Number(r.id), name: String(r.name) }));
}

/** Classes this user may post to (admins: all; teachers: their own; parents: none). */
export function postableClasses(user: CurrentUser): ClassRow[] {
  return user.role === "PARENT" ? [] : classesForUser(user);
}

export function getFeed(
  user: CurrentUser,
  filter: { type?: PostType; classId?: number } = {},
): PostView[] {
  const v = visibilityClause(user);
  const where = [v.sql];
  const params: (string | number)[] = [...v.params];
  if (filter.type) {
    where.push("p.type = ?");
    params.push(filter.type);
  }
  if (filter.classId) {
    where.push("p.class_id = ?");
    params.push(filter.classId);
  }

  const rows = db
    .prepare(
      `SELECT p.*, u.name AS author_name, u.role AS author_role, u.title AS author_title,
              c.name AS class_name,
              (SELECT COUNT(*) FROM post_likes l WHERE l.post_id = p.id) AS like_count,
              EXISTS (SELECT 1 FROM post_likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked
       FROM posts p
       JOIN users u ON u.id = p.author_id
       LEFT JOIN classes c ON c.id = p.class_id
       WHERE ${where.join(" AND ")}
       ORDER BY p.pinned DESC, p.created_at DESC
       LIMIT 50`,
    )
    .all(user.id, ...params) as Row[];

  const comments = commentsFor(rows.map((r) => Number(r.id)));

  return rows.map((r) => ({
    id: Number(r.id),
    type: r.type as PostType,
    title: (r.title as string) || null,
    body: String(r.body),
    image: (r.image as string) || null,
    eventAt: (r.event_at as string) || null,
    eventLocation: (r.event_location as string) || null,
    pinned: !!r.pinned,
    createdAt: String(r.created_at),
    author: {
      id: Number(r.author_id),
      name: String(r.author_name),
      role: r.author_role as Role,
      title: (r.author_title as string) || null,
    },
    classId: r.class_id === null ? null : Number(r.class_id),
    className: (r.class_name as string) || null,
    likeCount: Number(r.like_count),
    likedByMe: !!r.liked,
    comments: comments.get(Number(r.id)) ?? [],
  }));
}

function commentsFor(postIds: number[]): Map<number, CommentView[]> {
  const map = new Map<number, CommentView[]>();
  if (!postIds.length) return map;
  const rows = db
    .prepare(
      `SELECT c.id, c.post_id, c.body, c.created_at, u.id AS user_id, u.name, u.role
       FROM comments c JOIN users u ON u.id = c.user_id
       WHERE c.post_id IN (${postIds.map(() => "?").join(",")})
       ORDER BY c.created_at ASC`,
    )
    .all(...postIds) as Row[];
  for (const r of rows) {
    const list = map.get(Number(r.post_id)) ?? [];
    list.push({
      id: Number(r.id),
      body: String(r.body),
      createdAt: String(r.created_at),
      author: { id: Number(r.user_id), name: String(r.name), role: r.role as Role },
    });
    map.set(Number(r.post_id), list);
  }
  return map;
}

export type EventView = { id: number; title: string; eventAt: string; location: string | null; className: string | null };

export function upcomingEvents(user: CurrentUser, limit = 5): EventView[] {
  const v = visibilityClause(user);
  const rows = db
    .prepare(
      `SELECT p.id, p.title, p.body, p.event_at, p.event_location, c.name AS class_name
       FROM posts p LEFT JOIN classes c ON c.id = p.class_id
       WHERE ${v.sql} AND p.type = 'EVENT' AND p.event_at >= datetime('now')
       ORDER BY p.event_at ASC LIMIT ?`,
    )
    .all(...v.params, limit) as Row[];
  return rows.map((r) => ({
    id: Number(r.id),
    title: (r.title as string) || String(r.body).slice(0, 60),
    eventAt: String(r.event_at),
    location: (r.event_location as string) || null,
    className: (r.class_name as string) || null,
  }));
}

/** Visible events split into upcoming (soonest first) and past (latest first). */
export function eventTimeline(user: CurrentUser): { upcoming: PostView[]; past: PostView[] } {
  const now = new Date().toISOString().replace("T", " ").slice(0, 19);
  const events = getFeed(user, { type: "EVENT" }).filter((e) => e.eventAt);
  return {
    upcoming: events.filter((e) => e.eventAt! >= now).sort((a, b) => a.eventAt!.localeCompare(b.eventAt!)),
    past: events.filter((e) => e.eventAt! < now).sort((a, b) => b.eventAt!.localeCompare(a.eventAt!)),
  };
}

export type ChildView = { id: number; name: string; className: string | null };

export function childrenOf(parentId: number): ChildView[] {
  const rows = db
    .prepare(
      `SELECT s.id, s.name, c.name AS class_name FROM parent_students ps
       JOIN students s ON s.id = ps.student_id
       LEFT JOIN classes c ON c.id = s.class_id
       WHERE ps.parent_id = ? ORDER BY s.name`,
    )
    .all(parentId) as Row[];
  return rows.map((r) => ({ id: Number(r.id), name: String(r.name), className: (r.class_name as string) || null }));
}

// ---------- Admin ----------

export type PersonView = {
  id: number;
  name: string;
  email: string;
  role: Role;
  title: string | null;
  createdAt: string;
  links: string[]; // classes for teachers, children for parents
};

export function listPeople(schoolId: number): PersonView[] {
  const users = db
    .prepare("SELECT id, name, email, role, title, created_at FROM users WHERE school_id = ? ORDER BY role, name")
    .all(schoolId) as Row[];
  const teacherLinks = db
    .prepare(
      `SELECT tc.teacher_id AS uid, c.name FROM teacher_classes tc JOIN classes c ON c.id = tc.class_id
       WHERE c.school_id = ? ORDER BY c.name`,
    )
    .all(schoolId) as Row[];
  const parentLinks = db
    .prepare(
      `SELECT ps.parent_id AS uid, s.name FROM parent_students ps JOIN students s ON s.id = ps.student_id
       WHERE s.school_id = ? ORDER BY s.name`,
    )
    .all(schoolId) as Row[];
  const links = new Map<number, string[]>();
  for (const r of [...teacherLinks, ...parentLinks]) {
    const list = links.get(Number(r.uid)) ?? [];
    list.push(String(r.name));
    links.set(Number(r.uid), list);
  }
  return users.map((r) => ({
    id: Number(r.id),
    name: String(r.name),
    email: String(r.email),
    role: r.role as Role,
    title: (r.title as string) || null,
    createdAt: String(r.created_at),
    links: links.get(Number(r.id)) ?? [],
  }));
}

export type ClassDetail = {
  id: number;
  name: string;
  teachers: string[];
  students: { id: number; name: string; parents: string[] }[];
};

export function listClassesDetailed(schoolId: number): ClassDetail[] {
  const classes = db.prepare("SELECT id, name FROM classes WHERE school_id = ? ORDER BY name").all(schoolId) as Row[];
  const teachers = db
    .prepare(
      `SELECT tc.class_id, u.name FROM teacher_classes tc JOIN users u ON u.id = tc.teacher_id
       WHERE u.school_id = ? ORDER BY u.name`,
    )
    .all(schoolId) as Row[];
  const students = db
    .prepare("SELECT id, class_id, name FROM students WHERE school_id = ? ORDER BY name")
    .all(schoolId) as Row[];
  const parents = db
    .prepare(
      `SELECT ps.student_id, u.name FROM parent_students ps JOIN users u ON u.id = ps.parent_id
       WHERE u.school_id = ? ORDER BY u.name`,
    )
    .all(schoolId) as Row[];

  return classes.map((c) => ({
    id: Number(c.id),
    name: String(c.name),
    teachers: teachers.filter((t) => t.class_id === c.id).map((t) => String(t.name)),
    students: students
      .filter((s) => s.class_id === c.id)
      .map((s) => ({
        id: Number(s.id),
        name: String(s.name),
        parents: parents.filter((p) => p.student_id === s.id).map((p) => String(p.name)),
      })),
  }));
}

export function listStudents(schoolId: number): { id: number; name: string; className: string | null }[] {
  const rows = db
    .prepare(
      `SELECT s.id, s.name, c.name AS class_name FROM students s LEFT JOIN classes c ON c.id = s.class_id
       WHERE s.school_id = ? ORDER BY s.name`,
    )
    .all(schoolId) as Row[];
  return rows.map((r) => ({ id: Number(r.id), name: String(r.name), className: (r.class_name as string) || null }));
}

export function listClasses(schoolId: number): ClassRow[] {
  const rows = db.prepare("SELECT id, name FROM classes WHERE school_id = ? ORDER BY name").all(schoolId) as Row[];
  return rows.map((r) => ({ id: Number(r.id), name: String(r.name) }));
}

export function schoolStats(schoolId: number) {
  const count = (sql: string) => Number((db.prepare(sql).get(schoolId) as Row).n);
  return {
    teachers: count("SELECT COUNT(*) AS n FROM users WHERE school_id = ? AND role = 'TEACHER'"),
    parents: count("SELECT COUNT(*) AS n FROM users WHERE school_id = ? AND role = 'PARENT'"),
    students: count("SELECT COUNT(*) AS n FROM students WHERE school_id = ?"),
    classes: count("SELECT COUNT(*) AS n FROM classes WHERE school_id = ?"),
  };
}
