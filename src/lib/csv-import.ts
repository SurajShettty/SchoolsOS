import "server-only";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import type postgres from "postgres";
import { sql } from "./db";
import { regNoProblem, tidyRegNo } from "./student-meta";

export type ImportKind = "families" | "teachers";
export const MAX_ROWS = 2000;

/** Minimal RFC 4180 CSV parser: quoted fields, escaped quotes, commas/newlines inside quotes, CRLF, BOM. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (quoted) {
      if (ch === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, "");
const HEADERS: Record<ImportKind, Record<string, string[]>> = {
  families: {
    student: ["student", "studentname", "child", "childname", "name"],
    regNo: ["registrationnumber", "registrationno", "regno", "regnumber", "admissionnumber", "admissionno", "studentid"],
    class: ["class", "classname", "grade", "section", "classsection"],
    parentName: ["parent", "parentname", "parent1", "parent1name", "guardian", "guardianname"],
    parentEmail: ["parentemail", "parent1email", "email", "guardianemail"],
    parent2Name: ["parent2", "parent2name", "guardian2", "guardian2name"],
    parent2Email: ["parent2email", "guardian2email"],
  },
  teachers: {
    name: ["name", "teacher", "teachername", "fullname"],
    email: ["email", "teacheremail"],
    title: ["title", "subject", "role", "designation"],
    classes: ["classes", "class", "grades", "sections"],
  },
};
const REQUIRED: Record<ImportKind, string[]> = {
  families: ["student", "class", "parentEmail"],
  teachers: ["name", "email"],
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const lc = (s: string) => s.trim().toLowerCase();

export type PreviewRow = { line: number; cells: string[]; status: "ok" | "error"; note: string };

export type ImportPlan = {
  kind: ImportKind;
  rows: PreviewRow[];
  errorCount: number;
  newClasses: string[];
  newStudents: number;
  existingStudents: number;
  newAccounts: number;
  existingAccounts: number;
  links: number;
};

type Tx = postgres.Sql | postgres.TransactionSql;

type Parsed =
  | { error: string }
  | { headerMap: Record<string, number>; records: { line: number; cells: string[] }[] };

function readCsv(kind: ImportKind, text: string): Parsed {
  const all = parseCsv(text);
  if (all.length < 2) return { error: "The file needs a header row and at least one data row." };
  if (all.length - 1 > MAX_ROWS) return { error: `Import up to ${MAX_ROWS.toLocaleString()} rows at a time.` };
  const header = all[0]!.map(norm);
  const headerMap: Record<string, number> = {};
  for (const [field, aliases] of Object.entries(HEADERS[kind])) {
    const idx = header.findIndex((h) => aliases.includes(h));
    if (idx >= 0) headerMap[field] = idx;
  }
  // "email" is ambiguous in a families file only when parentEmail wasn't matched separately; aliases handle it.
  const missing = REQUIRED[kind].filter((f) => headerMap[f] === undefined);
  if (missing.length) {
    const expected = REQUIRED[kind].map((f) => HEADERS[kind][f]![0]).join(", ");
    return { error: `Couldn't find these columns: ${missing.join(", ")}. The header row should include: ${expected}.` };
  }
  return { headerMap, records: all.slice(1).map((cells, i) => ({ line: i + 2, cells })) };
}

/** Work out what an import would do, without changing anything. Runs inside `tx` when given. */
async function plan(db: Tx, schoolId: number, kind: ImportKind, text: string) {
  const parsed = readCsv(kind, text);
  if ("error" in parsed) return { error: parsed.error } as const;
  const { headerMap, records } = parsed;
  const get = (cells: string[], f: string) => (headerMap[f] === undefined ? "" : (cells[headerMap[f]!] ?? "").trim());

  const classes = await db<{ id: number; name: string }[]>`select id, name from classes where school_id = ${schoolId}`;
  const classByName = new Map(classes.map((c) => [lc(c.name), c]));
  const users = await db<{ id: number; email: string; role: string; school_id: number }[]>`
    select id, email, role, school_id from users`;
  const userByEmail = new Map(users.map((u) => [lc(u.email), u]));
  const students = await db<{ id: number; name: string; class_id: number | null; registration_number: string }[]>`
    select id, name, class_id, registration_number from students where school_id = ${schoolId}`;
  const studentKey = (name: string, classId: number | null) => `${lc(name)}|${classId ?? ""}`;
  const studentByKey = new Map(students.map((s) => [studentKey(s.name, s.class_id), s]));
  const studentByReg = new Map(students.map((s) => [lc(s.registration_number), s]));
  const fileRegs = new Map<string, string>(); // lc registration number -> "student|class" it was first used for

  const newClassNames = new Map<string, string>(); // lc -> display
  const newStudentKeys = new Set<string>();
  const newAccountEmails = new Map<string, string>(); // lc email -> name
  const existingAccountIds = new Set<number>();
  const rows: PreviewRow[] = [];
  let existingStudents = 0;
  let links = 0;

  // Actions to perform, in order.
  type Op =
    | { t: "family"; student: string; regNo: string; className: string; parents: { name: string; email: string }[] }
    | { t: "teacher"; name: string; email: string; title: string | null; classNames: string[] };
  const ops: Op[] = [];

  const noteClass = (name: string) => {
    if (!classByName.has(lc(name)) && !newClassNames.has(lc(name))) newClassNames.set(lc(name), name);
  };

  for (const { line, cells } of records) {
    if (kind === "families") {
      const student = get(cells, "student");
      const regNo = tidyRegNo(get(cells, "regNo"));
      const className = get(cells, "class");
      const parents = [
        { name: get(cells, "parentName"), email: lc(get(cells, "parentEmail")) },
        { name: get(cells, "parent2Name"), email: lc(get(cells, "parent2Email")) },
      ].filter((p) => p.email);

      const problem = !student
        ? "Missing student name"
        : !className
          ? "Missing class"
          : !parents.length
            ? "Missing parent email"
            : parents.find((p) => !EMAIL_RE.test(p.email))
              ? `"${parents.find((p) => !EMAIL_RE.test(p.email))!.email}" isn't a valid email`
              : parents.find((p) => {
                    const u = userByEmail.get(p.email);
                    return u && (u.role !== "PARENT" || u.school_id !== schoolId);
                  })
                ? `${parents.find((p) => userByEmail.get(p.email))!.email} already belongs to a non-parent account`
                : regNoProblem(regNo);
      if (problem) {
        rows.push({ line, cells, status: "error", note: problem });
        continue;
      }

      const cls = classByName.get(lc(className));
      const key = studentKey(student, cls?.id ?? null);
      // With a registration number, that number decides which student the row is about.
      if (regNo) {
        const owner = studentByReg.get(lc(regNo));
        const here = `${lc(student)}|${lc(className)}`;
        const named = cls ? studentByKey.get(key) : undefined;
        const regProblem =
          owner && lc(owner.name) !== lc(student)
            ? `Registration number ${regNo} belongs to ${owner.name}`
            : !owner && fileRegs.has(lc(regNo)) && fileRegs.get(lc(regNo)) !== here
              ? `Registration number ${regNo} is used for two students in this file`
              : !owner && named
                ? `${named.name} in ${className} already has registration number ${named.registration_number}`
                : null;
        if (regProblem) {
          rows.push({ line, cells, status: "error", note: regProblem });
          continue;
        }
        fileRegs.set(lc(regNo), here);
      }

      noteClass(className);
      const byReg = regNo ? studentByReg.get(lc(regNo)) : undefined;
      const isNewStudent = !byReg && (!cls || !studentByKey.has(key));
      const notes: string[] = [];
      if (isNewStudent) {
        const k = `${lc(student)}|${lc(className)}`;
        if (!newStudentKeys.has(k)) newStudentKeys.add(k);
        notes.push("new student");
      } else {
        existingStudents++;
        notes.push("student exists");
      }
      for (const p of parents) {
        const u = userByEmail.get(p.email);
        if (u) existingAccountIds.add(u.id);
        else if (!newAccountEmails.has(p.email)) {
          newAccountEmails.set(p.email, p.name || p.email.split("@")[0]!);
          notes.push(`new parent ${p.email}`);
        }
        links++;
      }
      ops.push({ t: "family", student, regNo, className, parents });
      rows.push({ line, cells, status: "ok", note: notes.join(" · ") });
    } else {
      const name = get(cells, "name");
      const email = lc(get(cells, "email"));
      const title = get(cells, "title") || null;
      const classNames = get(cells, "classes")
        .split(/[;|]/)
        .map((c) => c.trim())
        .filter(Boolean);
      const u = userByEmail.get(email);
      const problem = !name
        ? "Missing name"
        : !EMAIL_RE.test(email)
          ? `"${email}" isn't a valid email`
          : u && (u.role !== "TEACHER" || u.school_id !== schoolId)
            ? `${email} already belongs to a non-teacher account`
            : newAccountEmails.has(email)
              ? "Same email appears twice"
              : null;
      if (problem) {
        rows.push({ line, cells, status: "error", note: problem });
        continue;
      }
      classNames.forEach(noteClass);
      if (u) existingAccountIds.add(u.id);
      else newAccountEmails.set(email, name);
      links += classNames.length;
      ops.push({ t: "teacher", name, email, title, classNames });
      rows.push({ line, cells, status: "ok", note: u ? "teacher exists: classes added" : "new teacher" });
    }
  }

  const summary: ImportPlan = {
    kind,
    rows,
    errorCount: rows.filter((r) => r.status === "error").length,
    newClasses: [...newClassNames.values()],
    newStudents: newStudentKeys.size,
    existingStudents,
    newAccounts: newAccountEmails.size,
    existingAccounts: existingAccountIds.size,
    links,
  };
  return { summary, ops, header: Object.keys(headerMap) } as const;
}

export async function previewImport(schoolId: number, kind: ImportKind, text: string) {
  const res = await plan(sql, schoolId, kind, text);
  return "error" in res ? { error: res.error } : { plan: res.summary };
}

/** Apply an import in one transaction. Returns the ids of newly created accounts (for invites). */
export async function runImport(schoolId: number, kind: ImportKind, text: string) {
  return sql.begin(async (tx) => {
    const res = await plan(tx, schoolId, kind, text);
    if ("error" in res) return { error: res.error };
    const { ops, summary } = res;

    // Classes
    const classId = new Map<string, number>();
    for (const c of await tx<{ id: number; name: string }[]>`select id, name from classes where school_id = ${schoolId}`) {
      classId.set(lc(c.name), c.id);
    }
    for (const name of summary.newClasses) {
      const [c] = await tx<{ id: number }[]>`insert into classes (school_id, name) values (${schoolId}, ${name}) returning id`;
      classId.set(lc(name), c!.id);
    }

    // Accounts (new ones get an unusable random password until they accept their invite)
    const userId = new Map<string, number>();
    for (const u of await tx<{ id: number; email: string }[]>`select id, email from users where school_id = ${schoolId}`) {
      userId.set(lc(u.email), u.id);
    }
    const created: number[] = [];
    const placeholder = await bcrypt.hash(crypto.randomBytes(32).toString("hex"), 10);
    const ensureUser = async (email: string, name: string, role: "PARENT" | "TEACHER", title: string | null) => {
      const existing = userId.get(email);
      if (existing) return existing;
      const [u] = await tx<{ id: number }[]>`
        insert into users (school_id, name, email, password_hash, role, title)
        values (${schoolId}, ${name || email.split("@")[0]!}, ${email}, ${placeholder}, ${role}, ${title}) returning id`;
      userId.set(email, u!.id);
      created.push(u!.id);
      return u!.id;
    };

    // Students
    const studentId = new Map<string, number>();
    const studentIdByReg = new Map<string, number>();
    for (const s of await tx<{ id: number; name: string; class_id: number | null; registration_number: string }[]>`
      select id, name, class_id, registration_number from students where school_id = ${schoolId}`) {
      studentId.set(`${lc(s.name)}|${s.class_id ?? ""}`, s.id);
      studentIdByReg.set(lc(s.registration_number), s.id);
    }

    for (const op of ops) {
      if (op.t === "family") {
        const cid = classId.get(lc(op.className))!;
        const key = `${lc(op.student)}|${cid}`;
        let sid = op.regNo ? studentIdByReg.get(lc(op.regNo)) : studentId.get(key);
        if (!sid) {
          // A blank registration number gets the school's next number from the database.
          const [s] = await tx<{ id: number; registration_number: string }[]>`
            insert into students (school_id, class_id, name, registration_number)
            values (${schoolId}, ${cid}, ${op.student}, ${op.regNo || null}) returning id, registration_number`;
          sid = s!.id;
          studentId.set(key, sid);
          studentIdByReg.set(lc(s!.registration_number), sid);
        }
        for (const p of op.parents) {
          const pid = await ensureUser(p.email, p.name, "PARENT", null);
          await tx`insert into parent_students (parent_id, student_id) values (${pid}, ${sid}) on conflict do nothing`;
        }
      } else {
        const tid = await ensureUser(op.email, op.name, "TEACHER", op.title);
        for (const cn of op.classNames) {
          await tx`insert into teacher_classes (teacher_id, class_id) values (${tid}, ${classId.get(lc(cn))!}) on conflict do nothing`;
        }
      }
    }
    return { plan: summary, created };
  });
}
