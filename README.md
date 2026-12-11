# SchoolsOS

A central feed for a school community. Admins and teachers post announcements, events and class updates; parents see what's relevant to their children.

## Run it

1. Create a free project at [supabase.com](https://supabase.com).
2. Create `.env.local` in the project root (it is git-ignored):
   ```
   DATABASE_URL=postgresql://...        # Connect → Connection string (URI)
   SUPABASE_URL=https://xxxx.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=sb_secret_... # Project Settings → API Keys (secret key, never the publishable one)
   ```
3. Set up and start:
   ```bash
   npm install
   npm run db:setup     # creates tables + the private "post-images" bucket, adds a demo school
   npm run dev
   ```

Open http://localhost:3000.

| Role    | Email                  | Password      |
|---------|------------------------|---------------|
| Admin   | admin@greenwood.edu    | password123   |
| Teacher | meera@greenwood.edu    | password123   |
| Parent  | parent@greenwood.edu   | password123   |

### Email

Invites, password resets, post notifications and reminders are sent through [Resend](https://resend.com) when `RESEND_API_KEY` and `EMAIL_FROM` are set (see `.env.example`). Without them, every email, links included, is printed to the server console, so everything works locally. Each send is recorded in the `email_log` table (without message bodies, which can contain sign-in links).

`npm run db:setup -- --reset` deletes **all** SchoolsOS data and photos in the Supabase project and starts again with the demo school.

## Who sees what

- **Admin**: sees every post; posts to the whole school or any class; pins posts; deletes any post or comment; manages people, classes and students.
- **Teacher**: sees whole-school posts and posts for the classes they teach; posts to those classes or to the whole school.
- **Parent**: sees whole-school posts and posts for their children's classes; can like and comment.

## Features

- **Feed**: announcements, events and updates for the whole school or one class, with photos, pinning, likes and comments.
- **Editing**: authors and admins can edit a post's text, event details and photo (type and audience stay fixed). Edited posts are marked "Edited"; edits don't send new emails.
- **Accounts**: admins add people one at a time or by **CSV import** (`/admin/import`; templates in `public/templates`). New accounts get an **email invite** to set their own password; accounts given a temporary password must change it at first sign-in. **Forgot password** sends a 1-hour reset link. Everyone can change their password and email preferences under **Settings**.
- **Notifications**: new posts are emailed to the people who can see them. Each person chooses *announcements and events* (default), *every post*, or *none*.
- **Private messages** (`/messages`): one-to-one threads between a teacher and a parent about a specific child, kept out of the feed. Teachers can message parents of students they teach; parents can message their children's teachers. Only the two participants can read a thread; admins can't. A thread closes (read-only) if the teacher stops teaching the child or the parent is unlinked. Open threads update every few seconds and show "Seen". The other person gets one email per burst of messages (without the message text), and none while they have the thread open.
- **Read receipts**: authors and admins see "Seen by X of Y parents" on each post, who hasn't seen it, and can email those parents a reminder (at most every 12 hours). A post counts as seen after about a second on screen, or when opened from an email.

## Stack

Next.js 16 (App Router, Server Actions), TypeScript, Tailwind CSS v4, Supabase Postgres (via the `postgres` driver) and Supabase Storage, cookie sessions with bcrypt-hashed passwords.

- The app connects to Postgres directly. Row level security is on for every table with no policies, so Supabase's public Data API can't read anything.
- Photos go to a private bucket and are served through `/uploads/...` only to signed-in users.
- When deploying to serverless hosting (e.g. Vercel), use Supabase's **Transaction pooler** connection string (port 6543) for `DATABASE_URL`.

## Code map

- `db/schema.sql`: tables
- `scripts/db-setup.mjs`: applies the schema, creates the bucket, seeds the demo school
- `src/lib/db.ts`: Postgres client and Storage helpers
- `src/lib/auth.ts`: sessions, `requireUser()`
- `src/lib/queries.ts`: reads, including the visibility rules
- `src/lib/actions.ts`: every write, each with its own permission check
- `src/lib/email.ts`: sending (Resend or console) and email templates
- `src/lib/tokens.ts`, `src/lib/invites.ts`: one-time password links
- `src/lib/csv-import.ts`: CSV parsing, preview and import
- `src/lib/messages.ts`, `src/lib/message-actions.ts`: private messages
- `src/app/(app)/`: feed, events and admin pages
- `src/components/`: UI
