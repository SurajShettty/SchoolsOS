import "server-only";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";

export const DATA_DIR = path.join(process.cwd(), "data");
export const UPLOAD_DIR = path.join(DATA_DIR, "uploads");
const DB_PATH = path.join(DATA_DIR, "schoolsos.db");

const SCHEMA = `
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS schools (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  tagline TEXT
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('ADMIN','TEACHER','PARENT')),
  title TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS classes (
  id INTEGER PRIMARY KEY,
  school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS teacher_classes (
  teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  PRIMARY KEY (teacher_id, class_id)
);

CREATE TABLE IF NOT EXISTS students (
  id INTEGER PRIMARY KEY,
  school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  class_id INTEGER REFERENCES classes(id) ON DELETE SET NULL,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS parent_students (
  parent_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  PRIMARY KEY (parent_id, student_id)
);

CREATE TABLE IF NOT EXISTS posts (
  id INTEGER PRIMARY KEY,
  school_id INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  class_id INTEGER REFERENCES classes(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('UPDATE','ANNOUNCEMENT','EVENT')),
  title TEXT,
  body TEXT NOT NULL,
  image TEXT,
  event_at TEXT,
  event_location TEXT,
  pinned INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_posts_school ON posts(school_id, created_at DESC);

CREATE TABLE IF NOT EXISTS post_likes (
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY,
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

/** SQLite datetime string `n` hours from now (negative = in the past). */
function hoursFromNow(n: number) {
  return new Date(Date.now() + n * 3600_000).toISOString().replace("T", " ").slice(0, 19);
}

function seed(db: DatabaseSync) {
  const hash = bcrypt.hashSync("password123", 10);
  const school = db
    .prepare("INSERT INTO schools (name, tagline) VALUES (?, ?)")
    .run("Greenwood Public School", "Learning together, growing together");
  const schoolId = Number(school.lastInsertRowid);

  const addUser = db.prepare(
    "INSERT INTO users (school_id, name, email, password_hash, role, title) VALUES (?, ?, ?, ?, ?, ?)",
  );
  const user = (name: string, email: string, role: string, title: string) =>
    Number(addUser.run(schoolId, name, email, hash, role, title).lastInsertRowid);

  const admin = user("Priya Raman", "admin@greenwood.edu", "ADMIN", "Principal");
  const tMeera = user("Meera Iyer", "meera@greenwood.edu", "TEACHER", "Class teacher, Grade 5A");
  const tArjun = user("Arjun Mehta", "arjun@greenwood.edu", "TEACHER", "Science, Grades 5–6");
  const pRahul = user("Rahul Verma", "parent@greenwood.edu", "PARENT", "");
  const pAnita = user("Anita Desai", "anita@example.com", "PARENT", "");

  const addClass = db.prepare("INSERT INTO classes (school_id, name) VALUES (?, ?)");
  const c5a = Number(addClass.run(schoolId, "Grade 5A").lastInsertRowid);
  const c5b = Number(addClass.run(schoolId, "Grade 5B").lastInsertRowid);
  const c6a = Number(addClass.run(schoolId, "Grade 6A").lastInsertRowid);

  const tc = db.prepare("INSERT INTO teacher_classes (teacher_id, class_id) VALUES (?, ?)");
  tc.run(tMeera, c5a);
  tc.run(tArjun, c5a);
  tc.run(tArjun, c5b);
  tc.run(tArjun, c6a);

  const addStudent = db.prepare("INSERT INTO students (school_id, class_id, name) VALUES (?, ?, ?)");
  const sAarav = Number(addStudent.run(schoolId, c5a, "Aarav Verma").lastInsertRowid);
  const sDiya = Number(addStudent.run(schoolId, c6a, "Diya Verma").lastInsertRowid);
  const sKabir = Number(addStudent.run(schoolId, c5b, "Kabir Desai").lastInsertRowid);
  addStudent.run(schoolId, c5a, "Ishita Rao");
  addStudent.run(schoolId, c6a, "Vihaan Shah");

  const ps = db.prepare("INSERT INTO parent_students (parent_id, student_id) VALUES (?, ?)");
  ps.run(pRahul, sAarav);
  ps.run(pRahul, sDiya);
  ps.run(pAnita, sKabir);

  const addPost = db.prepare(
    `INSERT INTO posts (school_id, author_id, class_id, type, title, body, event_at, event_location, pinned, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const p1 = addPost.run(
    schoolId, admin, null, "ANNOUNCEMENT", "Winter break schedule",
    "School will be closed from December 24 to January 2. Classes resume on Monday, January 5. Wishing every family a restful holiday!",
    null, null, 1, hoursFromNow(-30),
  ).lastInsertRowid;
  const p2 = addPost.run(
    schoolId, admin, null, "EVENT", "Annual Sports Day",
    "Join us on the main ground for races, relays and the much-awaited parents' tug of war. Students should wear house colours.",
    hoursFromNow(24 * 9), "Main sports ground", 0, hoursFromNow(-20),
  ).lastInsertRowid;
  const p3 = addPost.run(
    schoolId, tMeera, c5a, "UPDATE", null,
    "Grade 5A had a wonderful time at the planetarium today 🌌 The children asked brilliant questions about black holes. Thank you to the parent volunteers who joined us!",
    null, null, 0, hoursFromNow(-5),
  ).lastInsertRowid;
  addPost.run(
    schoolId, tArjun, c6a, "ANNOUNCEMENT", "Science project submissions",
    "Grade 6A projects on renewable energy are due next Friday. Models can be brought to the lab any time after 2 pm.",
    null, null, 0, hoursFromNow(-3),
  );
  addPost.run(
    schoolId, tArjun, c5b, "EVENT", "Parent–teacher meeting",
    "Quarterly PTM for Grade 5B. Please book a 10-minute slot with the class office.",
    hoursFromNow(24 * 4), "Room 204", 0, hoursFromNow(-2),
  );
  addPost.run(
    schoolId, admin, null, "UPDATE", null,
    "Congratulations to our debate team for winning the inter-school championship 🏆 So proud of you all!",
    null, null, 0, hoursFromNow(-1),
  );

  const like = db.prepare("INSERT INTO post_likes (post_id, user_id) VALUES (?, ?)");
  like.run(p1, pRahul);
  like.run(p1, tMeera);
  like.run(p3, pRahul);
  like.run(p3, admin);
  like.run(p2, pAnita);

  const comment = db.prepare("INSERT INTO comments (post_id, user_id, body, created_at) VALUES (?, ?, ?, ?)");
  comment.run(p3, pRahul, "Aarav hasn't stopped talking about it. Thank you Ms. Iyer!", hoursFromNow(-4));
  comment.run(p3, tMeera, "He was a star, so curious about everything 😊", hoursFromNow(-3.5));
  comment.run(p2, pAnita, "Is there a parents' race this year too?", hoursFromNow(-10));
}

function open() {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  const db = new DatabaseSync(DB_PATH, { timeout: 5000 });
  db.exec(SCHEMA);
  if (!db.prepare("SELECT 1 FROM schools LIMIT 1").get()) {
    // IMMEDIATE takes the write lock up front, so two processes starting together can't both seed.
    db.exec("BEGIN IMMEDIATE");
    try {
      if (!db.prepare("SELECT 1 FROM schools LIMIT 1").get()) seed(db);
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  return db;
}

const globalForDb = globalThis as unknown as { __schoolsosDb?: DatabaseSync };
export const db = globalForDb.__schoolsosDb ?? open();
globalForDb.__schoolsosDb = db;

/** Run `fn` in a transaction. */
export function tx<T>(fn: () => T): T {
  db.exec("BEGIN");
  try {
    const out = fn();
    db.exec("COMMIT");
    return out;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
