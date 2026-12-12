// Super admin accounts for the SchoolsOS platform dashboard (/platform).
// They are not part of any school, so they can't be added from inside the app.
//
//   npm run platform:admin -- add you@example.com "Your Name"   create one (asks for a password)
//   npm run platform:admin -- password you@example.com           set a new password (signs them out everywhere)
//   npm run platform:admin -- remove you@example.com             delete one
//   npm run platform:admin -- list                               show who has access
//
// The password is typed here, in your terminal (shown as *). It is never shown, logged or passed as an argument.

import readline from "node:readline";
import postgres from "postgres";
import bcrypt from "bcryptjs";

const MIN_PASSWORD = 12;
const [command, emailArg, ...nameParts] = process.argv.slice(2);
const email = (emailArg ?? "").trim().toLowerCase();
const name = nameParts.join(" ").trim();

function usage(msg) {
  if (msg) console.error(msg + "\n");
  console.error(`Usage:
  npm run platform:admin -- add <email> "<name>"
  npm run platform:admin -- password <email>
  npm run platform:admin -- remove <email>
  npm run platform:admin -- list`);
  process.exit(1);
}

/** Read a password, showing * for each character typed. Piped input (no terminal) is read as is. */
function askHidden(question) {
  const stdin = process.stdin;
  if (!stdin.isTTY) {
    return new Promise((resolve) => {
      const rl = readline.createInterface({ input: stdin, terminal: false });
      process.stdout.write(question);
      rl.once("line", (line) => {
        rl.close();
        process.stdout.write("\n");
        resolve(line);
      });
    });
  }
  return new Promise((resolve) => {
    process.stdout.write(question);
    let value = "";
    const done = () => {
      stdin.off("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
      process.stdout.write("\n");
    };
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") {
          done();
          return resolve(value);
        }
        if (ch === "\u0003") {
          // Ctrl+C
          done();
          process.exit(130);
        }
        if (ch === "\u007f" || ch === "\b") {
          if (value) {
            value = value.slice(0, -1);
            process.stdout.write("\b \b");
          }
          continue;
        }
        if (ch < " ") continue;
        value += ch;
        process.stdout.write("*");
      }
    };
    stdin.setRawMode(true);
    stdin.setEncoding("utf8");
    stdin.resume();
    stdin.on("data", onData);
  });
}

async function newPassword() {
  const first = await askHidden(`New password (at least ${MIN_PASSWORD} characters): `);
  if (first.length < MIN_PASSWORD) usage(`The password must be at least ${MIN_PASSWORD} characters.`);
  if (process.stdin.isTTY) {
    const again = await askHidden("Type it again: ");
    if (again !== first) usage("The two passwords don't match.");
  }
  return bcrypt.hash(first, 12);
}

if (!process.env.DATABASE_URL) usage("Missing DATABASE_URL. Add it to .env.local (see README).");
if (!command) usage();
if (command !== "list" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) usage("Give a valid email address.");

const sql = postgres(process.env.DATABASE_URL, { prepare: false, max: 1, onnotice: () => {} });

try {
  if (command === "add") {
    if (!name) usage("Give the person's name too.");
    const [exists] = await sql`select 1 from platform_admins where lower(email) = ${email}`;
    if (exists) usage(`${email} already has access. To change the password: npm run platform:admin -- password ${email}`);
    const hash = await newPassword();
    await sql`insert into platform_admins (name, email, password_hash) values (${name}, ${email}, ${hash})`;
    console.log(`Done. ${name} can sign in at /login (the normal sign-in page).`);
  } else if (command === "password") {
    const [admin] = await sql`select id from platform_admins where lower(email) = ${email}`;
    if (!admin) usage(`No super admin with the email ${email}.`);
    const hash = await newPassword();
    await sql.begin(async (tx) => {
      await tx`update platform_admins set password_hash = ${hash} where id = ${admin.id}`;
      await tx`delete from platform_sessions where admin_id = ${admin.id}`;
    });
    console.log("Password changed. Any open sessions were signed out.");
  } else if (command === "remove") {
    const rows = await sql`delete from platform_admins where lower(email) = ${email} returning id`;
    console.log(rows.length ? `Removed ${email}.` : `No super admin with the email ${email}.`);
  } else if (command === "list") {
    const rows = await sql`select name, email, created_at, last_seen_at from platform_admins order by created_at`;
    if (!rows.length) console.log('No super admins yet. Add one: npm run platform:admin -- add you@example.com "Your Name"');
    for (const r of rows) {
      const seen = r.last_seen_at ? r.last_seen_at.toISOString().slice(0, 16).replace("T", " ") : "never";
      console.log(`${r.name} <${r.email}>  last signed in: ${seen}`);
    }
  } else {
    usage(`Unknown command "${command}".`);
  }
} finally {
  await sql.end();
}
