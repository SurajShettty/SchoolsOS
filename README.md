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

- **Phone app (PWA)**: SchoolsOS installs to the home screen with its own icon and opens full screen, with no browser bars. On phones the feed shows a dismissible *Get the SchoolsOS app* card: one tap installs it on Android (Chrome, Edge, Samsung Internet), and iPhone users get the *Share → Add to Home Screen* steps. The same help is always under **Settings → Install the app**. If a page can't load because the phone is offline, a friendly offline page appears and reloads by itself when the connection returns. Inside the app, an *offline* notice appears, and taps or posts made without signal go through once it's back. Pages are never stored on the phone. Form fields are 16px on phones so iPhones don't zoom in when typing. Files: `src/app/manifest.ts`, `public/sw.js`, `public/offline.html`, `public/icons/`, `src/app/icon.svg`, `src/app/apple-icon.png`, `src/components/pwa.tsx`.
- **School signup** (`/signup`, linked from the sign-in page): anyone can create a new school's space by giving its name and their own name, email and password. They become its first admin and are signed straight in. Each school only ever sees its own people and posts. Until the school has classes, students, teachers and parents, and a first post, its admins see a *get started* checklist at the top of the feed. Admins can rename the school and set its tagline under **Settings**. Emails already in use are turned away (one account per email across all schools), and a hidden form field turns away simple bots.
- **Feed**: announcements, events, permission slips and updates for the whole school or one class, with photos, pinning, reactions and comments.
- **Reactions**: 👍 Like, 👏 Clap, ❤️ Love or 🎉 Celebrate, one per person per post. One tap on *Like* gives 👍, and tapping again takes your reaction back. The others are under the smiley next to it, or open by hovering (on a computer) or pressing and holding (on a phone); picking your current reaction removes it. The total opens a list of who reacted, filterable by reaction. (Older likes were carried over as ❤️.) The set lives in `src/lib/reactions.ts`.
- **Events**: everyone except the organiser can answer *Going* / *Not going* (tap again to clear) until the event starts; totals are shown to all, names (and parents who haven't replied) to the organiser and admins. *Add to calendar* opens Google Calendar or downloads an `.ics` file for Apple Calendar / Outlook (`/posts/<id>/event.ics`); entries last 1 hour. Event emails include an *Add to Google Calendar* link. An event can also **ask parents for permission** (trips, outings): it then works like a permission slip below, alongside the RSVP, and without a reply-by date answers close when the event starts.
- **Permission slips**: tick *Ask parents for permission* on an announcement (e.g. photos in the yearbook) or an event (trips and outings) to ask a yes or no for each child it covers (the class, or the whole school), with an optional reply-by date. Each parent sees one row per child of theirs; either parent can answer, and the latest answer stands, recorded with who gave it and when. Answers can change until the end of the reply-by date (in the poster's time zone), then lock. The author, admins and the class's teachers see "X of Y children answered", lists of *Waiting* / *Yes* / *No* (flagging children with no parent account, who need a paper slip, and whether each parent has seen the post), can email a reminder to parents of unanswered children (at most every 12 hours), and can download the list as CSV (`/posts/<id>/consent.csv`). Emails name the parent's own children. Permission requests reach every parent they ask, even those who turned notifications off. An announcement that asks is badged *Permission*. Parents see slips still awaiting their answer in a *Waiting for your answer* card: in the feed's side column on computers, and at the top of the feed on phones and tablets. (Permission used to be a post type of its own; those posts were turned into announcements that ask, keeping their answers.)
- **Quick polls**: a *Poll* post asks a question (e.g. *Which day suits you for the picnic?*) with 2 to 6 options, optional details, and optionally *Let people pick more than one* and a closing time. Everyone who can see it votes, except whoever asked; teachers included. Tap an option to vote, another to change, or yours again to take it back. Results (percentages and counts) show once you've voted, or when the poll closes; until then they're hidden so early votes don't sway anyone. Only the person who asked and admins see who voted for what, plus which parents haven't voted, and they can *Close poll* or *Reopen* it at any time. The email and push list the options. The feed has a *Polls* tab. Options can't be edited once posted (the question and details can).
- **Absences** (`/absences`): parents report a child *away all day* (one day or several), *arriving late* or *leaving early* (with a time), with a reason (sick, appointment, family, other) and an optional note, from today up to 60 days ahead or 7 days back. *Report an absence* is on their feed. The child's class teachers get a push notification and an email (without the note, which can be medical); if the child has no class teacher, the admins do. Teachers see their classes' reports (admins see the whole school): today's, grouped by class, then coming up and the last 30 days, and can *mark as seen*, which the parent then sees. The nav shows how many of today's reports nobody has marked seen, and the feed's side column lists who's away today. Parents can cancel a report until it's over. Notes are only visible to the child's parents, class teachers and admins. "Today" is in the school's time zone, set under **Settings → School** (taken from the founder's browser at signup).
- **Parent–teacher meetings** (`/meetings/<id>`, from the **Events** page): a teacher (for a class they teach) or an admin picks *Set up meetings*, chooses the class, the length of each meeting (5–30 minutes), one or more blocks of free time (e.g. *Thu 4–6 pm*, *Sat 9–11 am*), and optionally a place and a note. The blocks are cut into back-to-back slots (up to 200, up to 90 days ahead, in the school's time zone). Every parent in the class is emailed and pushed straight away, whatever their notification setting, and sees a *Book a meeting for …* card on their feed. Parents pick one time per child (a parent with two children in the class books each), can move to another free time or cancel until it starts, and can add it to Google Calendar or download an `.ics` (`/meetings/<id>/booking.ics`). If two parents tap the same time, only the first gets it. Parents never see which other children are booked, only that a time is taken. Staff see the schedule with each child and parent, who's still to book (children with no parent account are flagged so the school can arrange a time directly), and can *Remind families* who haven't booked (at most every 12 hours). The organiser and admins can cancel a booking (the family is asked to pick another time) or the whole round (families with a booking are told); other teachers of the class can view it. Each booked family gets a reminder the day before, sent the same way as scheduled post emails (below).
- **Scheduled posts**: *Schedule* in the composer picks a publish time (one-tap *Tomorrow, 8 am* / *Monday, 8 am*), in the poster's time zone, up to 90 days ahead. Until then the post is hidden from everyone except its author and admins, who see it under **Scheduled** at the top of the feed with *Publish now*, *Edit or reschedule* and *Delete*. It appears on time automatically, dated at its publish time; its emails go out then (see below).
- **Editing**: authors and admins can edit a post's text, event details, reply-by date and photo (type and audience stay fixed). Edited posts are marked "Edited"; edits don't send new emails.
- **Accounts**: admins add people one at a time or by **CSV import** (`/admin/import`; templates in `public/templates`). New accounts get an **email invite** to set their own password; accounts given a temporary password must change it at first sign-in. **Forgot password** sends a 1-hour reset link. Everyone can change their password and email preferences under **Settings**.
- **Notifications**: new posts are emailed to the people who can see them, and sent as **push notifications** to devices where they've turned those on. Each person chooses *announcements, events, polls and permission requests* (default), *every post*, or *only permission requests*; it applies to email and push alike. Private messages and reminders notify too. See *Push notifications* below.
- **Private messages** (`/messages`): one-to-one threads between a teacher and a parent about a specific child, kept out of the feed. Teachers can message parents of students they teach; parents can message their children's teachers. Only the two participants can read a thread; admins can't. A thread closes (read-only) if the teacher stops teaching the child or the parent is unlinked. Open threads update every few seconds and show "Seen". The other person gets one email per burst of messages (without the message text), and none while they have the thread open.
- **Read receipts**: authors and admins see "Seen by X of Y parents" on each post, who hasn't seen it, and can email those parents a reminder (at most every 12 hours). A post counts as seen after about a second on screen, or when opened from an email.

### Installing on phones

- Installing needs HTTPS, so it works on the deployed site (and on `localhost` on the same computer), not on `http://<your-PC's-IP>:3000` from a phone. To try it on a phone before deploying, run `npx next dev --experimental-https`, or use a tunnel such as `ngrok`.
- On iPhone the installed app keeps its own sign-in, separate from Safari's, so people sign in once more after adding it. The install steps say so.
- Links in emails open in the phone's browser, not the installed app (on Android, Chrome may offer to open them in the app).
- After you change `public/sw.js`, bump `CACHE` in it so phones pick up the new offline page.

### Push notifications

- Needs VAPID keys in `.env.local` (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`; make a pair with `npx web-push generate-vapid-keys`). Without them only email is sent and the switch is hidden. Keep the same keys once people have turned notifications on: new keys mean everyone has to turn them on again.
- People turn them on per device under **Settings → Notifications on this device** (with *Send a test*), or from a one-time card in the feed (shown in the installed app and on computers). On iPhone and iPad they only work in the installed app (iOS 16.4+), which the settings card explains.
- Each device is tied to the sign-in it was turned on in: signing out stops notifications there, and signing back in as the same person resumes them. Someone else signing in on that device doesn't get them until they turn them on.
- Notifications open the post or conversation when tapped. Message notifications say who wrote and about which child, never the message itself. A newer notification about the same post replaces the older one.
- The server only sends to the browsers' own push services (Google, Mozilla, Microsoft, Apple). Expired devices are removed automatically. Code: `src/lib/push.ts`, `src/lib/push-actions.ts`, `src/components/push.tsx`, and the `push` handlers in `public/sw.js`.

### Scheduled post emails

A scheduled post *appears* on time by itself (it's just hidden until its publish time). Its *emails* are sent by `publishDuePosts()`, which claims each due post once, so it's safe to run from several places. The day-before meeting reminders (`sendMeetingReminders()`) run alongside it, in the same three places:

- **Long-running server** (`npm run dev`, `npm start`): a timer started in `src/instrumentation.ts` checks every minute. Restart the server once after updating for the timer to start.
- **Serverless** (e.g. Vercel): set `CRON_SECRET` and `APP_URL`, then call `GET /api/cron/publish` with `Authorization: Bearer <CRON_SECRET>` every few minutes, from Vercel Cron (Pro plan for per-minute schedules), Supabase `pg_cron` + `pg_net`, or any cron service.
- **Backstop**: any feed page load also sends due emails (and meeting reminders), so they go out at the latest when someone next opens the app.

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
- `src/lib/push.ts`, `src/lib/push-actions.ts`: push notifications
- `src/lib/absences.ts`, `src/lib/absence-actions.ts`, `src/lib/absence-meta.ts`: absence reports
- `src/lib/meetings.ts`, `src/lib/meeting-actions.ts`, `src/lib/meeting-notify.ts`, `src/lib/meeting-meta.ts`, `src/components/meeting*.tsx`, `src/app/(app)/meetings`: parent–teacher meeting booking
- `src/lib/poll-actions.ts`, `src/lib/poll-meta.ts`, `src/components/poll.tsx` (queries in `src/lib/queries.ts`): quick polls
- `src/lib/time.ts`: reading a date and time typed in a given time zone
- `src/lib/tokens.ts`, `src/lib/invites.ts`: one-time password links
- `src/lib/csv-import.ts`: CSV parsing, preview and import
- `src/lib/messages.ts`, `src/lib/message-actions.ts`: private messages
- `src/lib/publish.ts`, `src/instrumentation.ts`, `src/app/api/cron/publish`: sending emails for scheduled posts
- `src/app/(app)/`: feed, events and admin pages
- `src/components/`: UI
