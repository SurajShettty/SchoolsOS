// Sets up the Supabase database and storage for SchoolsOS.
//
//   npm run db:setup          create tables + photo bucket, add the demo school if the database is empty
//   npm run db:setup -- --reset   delete ALL SchoolsOS data and photos first, then set up again
//
// Reads DATABASE_URL, SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from .env.local.

import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";
import bcrypt from "bcryptjs";

const BUCKET = "post-images";
const reset = process.argv.includes("--reset");

for (const k of ["DATABASE_URL", "SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]) {
  if (!process.env[k]) {
    console.error(`Missing ${k}. Add it to .env.local (see README).`);
    process.exit(1);
  }
}

const sql = postgres(process.env.DATABASE_URL, { prepare: false, max: 1, onnotice: () => {} });
const storageBase = new URL(process.env.SUPABASE_URL).origin + "/storage/v1";
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const storage = (p, init = {}) =>
  fetch(storageBase + p, {
    ...init,
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...init.headers },
  });

const TABLES = [
  "timetable_notices", "timetable_periods", "calendar_feeds", "holidays", "poll_votes", "poll_options", "meeting_slots", "meetings", "absences", "push_subscriptions", "consent_responses", "event_rsvps", "messages", "conversations", "email_log", "post_reads", "password_tokens", "comments", "post_reactions", "post_likes", "posts", "parent_students", "students",
  "teacher_classes", "classes", "sessions", "users", "schools",
];

async function main() {
  if (reset) {
    console.log("Resetting: dropping tables and emptying the photo bucket…");
    await sql.unsafe(`drop table if exists ${TABLES.join(", ")} cascade`);
    await storage(`/bucket/${BUCKET}/empty`, { method: "POST" });
  }

  console.log("Applying db/schema.sql…");
  await sql.unsafe(fs.readFileSync(path.join(import.meta.dirname, "..", "db", "schema.sql"), "utf8"));

  const bucket = await storage(`/bucket/${BUCKET}`);
  if (bucket.status === 200) {
    console.log(`Photo bucket "${BUCKET}" already exists.`);
  } else {
    const res = await storage("/bucket", {
      method: "POST",
      body: JSON.stringify({
        id: BUCKET,
        name: BUCKET,
        public: false,
        file_size_limit: 5 * 1024 * 1024,
        allowed_mime_types: ["image/jpeg", "image/png", "image/webp", "image/gif"],
      }),
    });
    if (!res.ok) throw new Error(`Could not create bucket: ${res.status} ${await res.text()}`);
    console.log(`Created private photo bucket "${BUCKET}".`);
  }

  const [{ n }] = await sql`select count(*)::int as n from schools`;
  if (n > 0) {
    console.log("Database already has data; skipping demo seed.");
  } else {
    await sql.begin(seed);
    console.log("Added the demo school (password for every demo account: password123).");
  }
  console.log("Done.");
}

const hoursFromNow = (h) => new Date(Date.now() + h * 3600_000);

// The demo school is in India (UTC+5:30 all year), so its events sit at sensible local times.
const DEMO_TZ = "Asia/Kolkata";
const IST_MS = 330 * 60_000;
/** `days` from today, at hour:minute school time. */
const schoolTime = (days, hour, minute = 0) => {
  const local = new Date(Date.now() + IST_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + days, hour, minute) - IST_MS);
};

async function seed(tx) {
  const hash = bcrypt.hashSync("password123", 10);
  const [school] = await tx`
    insert into schools (name, tagline, time_zone) values ('Greenwood Public School', 'Learning together, growing together', ${DEMO_TZ})
    returning id`;
  const schoolId = school.id;

  const user = async (name, email, role, title) =>
    (await tx`insert into users (school_id, name, email, password_hash, role, title)
              values (${schoolId}, ${name}, ${email}, ${hash}, ${role}, ${title}) returning id`)[0].id;
  const admin = await user("Priya Raman", "admin@greenwood.edu", "ADMIN", "Principal");
  const tMeera = await user("Meera Iyer", "meera@greenwood.edu", "TEACHER", "Class teacher, Grade 5A");
  const tArjun = await user("Arjun Mehta", "arjun@greenwood.edu", "TEACHER", "Science, Grades 5–6");
  const pRahul = await user("Rahul Verma", "parent@greenwood.edu", "PARENT", null);
  const pAnita = await user("Anita Desai", "anita@example.com", "PARENT", null);

  const cls = async (name) => (await tx`insert into classes (school_id, name) values (${schoolId}, ${name}) returning id`)[0].id;
  const c5a = await cls("Grade 5A");
  const c5b = await cls("Grade 5B");
  const c6a = await cls("Grade 6A");

  await tx`insert into teacher_classes ${tx([
    { teacher_id: tMeera, class_id: c5a },
    { teacher_id: tArjun, class_id: c5a },
    { teacher_id: tArjun, class_id: c5b },
    { teacher_id: tArjun, class_id: c6a },
  ])}`;

  const student = async (classId, name) =>
    (await tx`insert into students (school_id, class_id, name) values (${schoolId}, ${classId}, ${name}) returning id`)[0].id;
  const sAarav = await student(c5a, "Aarav Verma");
  const sDiya = await student(c6a, "Diya Verma");
  const sKabir = await student(c5b, "Kabir Desai");
  await student(c5a, "Ishita Rao");
  await student(c6a, "Vihaan Shah");

  await tx`insert into parent_students ${tx([
    { parent_id: pRahul, student_id: sAarav },
    { parent_id: pRahul, student_id: sDiya },
    { parent_id: pAnita, student_id: sKabir },
  ])}`;

  const post = async (p) =>
    (await tx`insert into posts ${tx({
      school_id: schoolId, class_id: null, title: null, event_at: null, event_location: null, pinned: false, time_zone: DEMO_TZ, ...p,
    })} returning id`)[0].id;

  const p1 = await post({
    author_id: admin, type: "ANNOUNCEMENT", title: "Winter break schedule", pinned: true, created_at: hoursFromNow(-30),
    body: "School will be closed from December 24 to January 2. Classes resume on Monday, January 5. Wishing every family a restful holiday!",
  });
  const p2 = await post({
    author_id: admin, type: "EVENT", title: "Annual Sports Day", created_at: hoursFromNow(-20),
    event_at: schoolTime(9, 9), event_location: "Main sports ground",
    body: "Join us on the main ground for races, relays and the much-awaited parents' tug of war. Students should wear house colours.",
  });
  const p3 = await post({
    author_id: tMeera, class_id: c5a, type: "UPDATE", created_at: hoursFromNow(-5),
    body: "Grade 5A had a wonderful time at the planetarium today 🌌 The children asked brilliant questions about black holes. Thank you to the parent volunteers who joined us!",
  });
  await post({
    author_id: tArjun, class_id: c6a, type: "ANNOUNCEMENT", title: "Science project submissions", created_at: hoursFromNow(-3),
    body: "Grade 6A projects on renewable energy are due next Friday. Models can be brought to the lab any time after 2 pm.",
  });
  await post({
    author_id: tArjun, class_id: c5b, type: "EVENT", title: "Parent–teacher meeting", created_at: hoursFromNow(-2),
    event_at: schoolTime(4, 16), event_location: "Room 204",
    body: "Quarterly PTM for Grade 5B. Please book a 10-minute slot with the class office.",
  });
  await post({
    author_id: admin, type: "UPDATE", created_at: hoursFromNow(-1),
    body: "Congratulations to our debate team for winning the inter-school championship 🏆 So proud of you all!",
  });

  // Permission slips: Rahul still needs to answer both; Anita has said yes for Kabir.
  await post({
    author_id: tMeera, class_id: c5a, type: "ANNOUNCEMENT", needs_consent: true, title: "Museum field trip on Friday", created_at: hoursFromNow(-4),
    respond_by: schoolTime(3, 23, 59),
    body: "Grade 5A is visiting the National Science Museum on Friday. We'll leave by bus at 9 am and be back by 2 pm. Please pack a packed lunch and a water bottle.\n\nMay your child come on the trip?",
  });
  const slip = await post({
    author_id: admin, type: "ANNOUNCEMENT", needs_consent: true, title: "Photos in the school yearbook", created_at: hoursFromNow(-26),
    respond_by: schoolTime(10, 23, 59),
    body: "We'd like to include class and activity photos in this year's yearbook and on the school noticeboards. Photos are never shared outside the school.\n\nMay we include your child in school photos?",
  });
  await tx`insert into consent_responses ${tx([{ post_id: slip, student_id: sKabir, answer: "yes", parent_id: pAnita }])}`;

  // Anita has reported Kabir off sick today; his teacher hasn't marked it seen yet.
  const schoolToday = new Date(Date.now() + IST_MS).toISOString().slice(0, 10);
  await tx`insert into absences ${tx([{
    school_id: schoolId, student_id: sKabir, reported_by: pAnita, kind: "absent", start_date: schoolToday, end_date: schoolToday,
    reason: "sick", note: "Fever since last night. He should be back tomorrow.", created_at: hoursFromNow(-1.5),
  }])}`;

  // A quick poll: Anita and Meera have voted; Rahul hasn't yet.
  const poll = await post({
    author_id: admin, type: "POLL", title: "Which day suits you for the school picnic?", created_at: hoursFromNow(-5),
    poll_closes_at: schoolTime(5, 18), body: "Families are welcome! We'll go with the most popular day.",
  });
  const opts = await tx`insert into poll_options ${tx(["Saturday morning", "Saturday afternoon", "Sunday morning"].map((label, position) => ({ post_id: poll, position, label })))} returning id`;
  await tx`insert into poll_votes ${tx([
    { post_id: poll, option_id: opts[0].id, user_id: pAnita },
    { post_id: poll, option_id: opts[2].id, user_id: tMeera },
  ])}`;

  await tx`insert into post_reactions ${tx([
    { post_id: p1, user_id: pRahul, reaction: "like" },
    { post_id: p1, user_id: tMeera, reaction: "heart" },
    { post_id: p3, user_id: pRahul, reaction: "clap" },
    { post_id: p3, user_id: admin, reaction: "heart" },
    { post_id: p2, user_id: pAnita, reaction: "party" },
  ])}`;

  await tx`insert into event_rsvps ${tx([
    { post_id: p2, user_id: pAnita, status: "going" },
    { post_id: p2, user_id: tMeera, status: "going" },
  ])}`;

  // Grade 5A's week: the same day plan Monday to Friday, with Science on Tue/Thu and Art on Mon/Wed/Fri.
  const day = [
    ["08:30", "09:15", "English", tMeera, "Room 5A"],
    ["09:15", "10:00", "Maths", tMeera, "Room 5A"],
    ["10:00", "10:20", "Break", null, null],
    ["10:20", "11:05", null, null, null], // Science or Art, below
    ["11:05", "11:50", "Hindi", tMeera, "Room 5A"],
    ["11:50", "12:30", "Lunch", null, "Dining hall"],
    ["12:30", "13:15", "Social Studies", tMeera, "Room 5A"],
  ];
  const periods = [];
  for (const d of [1, 2, 3, 4, 5]) {
    for (const [s, e, subject, teacher, room] of day) {
      const science = d === 2 || d === 4;
      periods.push({
        school_id: schoolId, class_id: c5a, day: d, starts_at: s, ends_at: e,
        subject: subject ?? (science ? "Science" : "Art"),
        teacher_id: subject ? teacher : science ? tArjun : tMeera,
        room: subject ? room : science ? "Science lab" : "Art room",
      });
    }
  }
  await tx`insert into timetable_periods ${tx(periods)}`;

  // A private conversation between Aarav's teacher and his dad; the last message is still unread by him.
  const [conv] = await tx`
    insert into conversations (school_id, student_id, teacher_id, parent_id, last_message_at, teacher_read_at, parent_read_at)
    values (${schoolId}, ${sAarav}, ${tMeera}, ${pRahul}, ${hoursFromNow(-1)}, ${hoursFromNow(-1)}, ${hoursFromNow(-2.5)})
    returning id`;
  await tx`insert into messages ${tx([
    { conversation_id: conv.id, sender_id: pRahul, body: "Hi Ms. Iyer, Aarav has been finding the new maths homework hard. Is there anything we can do at home?", created_at: hoursFromNow(-3) },
    { conversation_id: conv.id, sender_id: tMeera, body: "Thanks for letting me know! He's doing well in class. A few minutes of times-tables practice each evening would really help.", created_at: hoursFromNow(-2.6) },
    { conversation_id: conv.id, sender_id: tMeera, body: "I'll also send home some extra practice sheets on Friday.", created_at: hoursFromNow(-1) },
  ])}`;

  await tx`insert into comments ${tx([
    { post_id: p3, user_id: pRahul, body: "Aarav hasn't stopped talking about it. Thank you Ms. Iyer!", created_at: hoursFromNow(-4) },
    { post_id: p3, user_id: tMeera, body: "He was a star, so curious about everything 😊", created_at: hoursFromNow(-3.5) },
    { post_id: p2, user_id: pAnita, body: "Is there a parents' race this year too?", created_at: hoursFromNow(-10) },
  ])}`;
}

try {
  await main();
} catch (e) {
  console.error("Setup failed:", e.message);
  process.exitCode = 1;
} finally {
  await sql.end();
}
