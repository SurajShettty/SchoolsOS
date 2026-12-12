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

### Super admin (the platform dashboard)

The people who run SchoolsOS itself sign in on the normal sign-in page (`/login`), like everyone else, and land on the all-schools dashboard at **`/platform`**. A super admin is not a member of any school: the account lives in its own table (`platform_admins`), with its own sessions and its own cookie (sent only to `/platform` pages, signed out after 12 hours), so a super admin session doesn't open the school app and a school login doesn't open `/platform`. If an email belongs to both a school account and a super admin, the school account's password signs in to the school and the super admin password to the platform. After 5 wrong passwords for a super admin's email, it is locked out for 15 minutes. Session tokens are stored only as hashes.

Super admins can't be created from the app. Add one from a terminal; the password is typed there and never shown:

```bash
npm run platform:admin -- add you@example.com "Your Name"
npm run platform:admin -- password you@example.com   # new password; signs them out everywhere
npm run platform:admin -- remove you@example.com
npm run platform:admin -- list
```

- **All schools** (`/platform`): number of schools (active ones, quiet ones, new ones), share of parents active, posts published (vs the period before), failed emails, and accounts by role, all for the last 7, 30 or 90 days. Two charts show people active per day and posts published per day (UTC). The schools table can be searched and sorted (recently active, newest, most parents, name). Each school gets one status: *Setting up* (missing classes, teachers, students or parents, or no parent has signed in), *Quiet 14+ days*, *Email failures* or *Active*.
- **One school** (`/platform/schools/<id>`): the same figures for that school with charts in its time zone, its admins' names and emails (whom to contact), a setup checklist, emails sent and failed by kind, and the latest delivery errors.
- **Privacy**: only counts and dates. No post or message content, and no parent or student names or emails. Addresses inside delivery errors are hidden down to their domain.

`npm run db:setup -- --reset` doesn't remove super admins.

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
- **School calendar subscription** (**Events → Add to my calendar**): everyone gets a private calendar address (`/calendar/<token>.ics`) with one-tap **Google Calendar** and **Apple Calendar** buttons, and a copyable address for Outlook or other apps. It holds the events that person can see (whole school plus their classes or children's classes; scheduled posts only once published), the school's **holidays** as all-day entries, and their booked parent–teacher meeting times (parents: their children's; teachers: the meetings they run). Calendar apps refresh it by themselves (Apple every few hours, Google within a day), so new, edited and deleted events follow. Calendar apps can't sign in, so the secret token in the address is the key; it's 32 random characters, reads only, and *Make a new address* replaces it if it was shared. Google subscribes from its own servers, so it only works once the app is on a public address (not localhost). The feed covers 60 days back to 18 months ahead.
- **Event end times**: events have a start and an optional end (up to 14 days later), set when posting or editing. Cards, the Events page and the side panel show "4:00 PM – 6:30 PM", or the end date too for events over several days; emails, *Add to calendar* downloads and subscribed calendars use the real end. Without an end, calendars show one hour. An event that has started but not ended still counts as upcoming. RSVPs and permission replies still close when it starts.
- **Timetable** (`/timetable`; on phones under **More**): each class's week, period by period, in the school's time zone.
  - **Admins** (any class) and **class teachers** (the classes they teach, as set on People / Classes) pick a class and use *Add period* (or *Add* under a day): subject, start and end, an optional teacher and room, on one or several days at once (e.g. English Monday to Friday). The times suggested follow the day's last period. Selecting a period edits it, moves it to another day or removes it. Breaks and lunch are periods with no teacher; they're shown quieter.
  - Refused with a clear message: a period overlapping another in the same class, a teacher booked in two classes at once, an end before the start, more than 20 periods a day.
  - **Teachers** open on their own week across all their classes, and can look at any class's or colleague's week; they can change only their own classes'. **Parents** see their child's class (a switch for each child in a different class), and only their own children's.
  - Today's column is marked, with *Now* and *Next* on the current and next period. On a holiday, today says "No school today". On phones it's one day at a time, opening on today.
  - The feed's side panel shows teachers *Your classes today* and parents *Today at school* (now, next and the day's subjects for each child).
  - **Import from a spreadsheet** (`/timetable/import`, button on the Timetable page): a CSV with `class, day, start, end, subject, teacher, room` (template in `public/templates/timetable.csv`). One row can cover several days (`Mon-Fri`, `Tue; Thu`, `Mon, Wed & Fri`, `weekdays`); times can be `8:30`, `08:30`, `8:30 AM` or `13:15`; the teacher is their name or email. For each class in the file, *Replace its timetable* (the default) or *Add to it*. The preview checks every row (unknown class or teacher, unreadable day or time, overlaps in the file or with periods kept, a teacher in two places, someone else's class) and nothing is imported until all rows are fine. Class teachers can import only their classes. Classes aren't created by the import.
  - **Change notices**: when a class's timetable changes (by hand or by import), its parents, its teachers and anyone teaching a period there get one email and push notification, 10 minutes after the last change, listing what changed ("Monday 10:20 AM: Science → Art", "Friday 1:15 PM: Music (new)"; long lists are cut short). The people who made the changes aren't told, nor anyone with notifications set to *None*. Changing something and putting it back sends nothing. Sent by the same minute timer / cron / feed backstop as scheduled posts (`sendTimetableNotices()` in `src/lib/timetable-notify.ts`; state in the `timetable_notices` table).
  - New installs get a demo week for Grade 5A.
- **Holidays** (admins, on **Events**): a name and a first day, plus an optional last day for breaks. Everyone sees upcoming holidays on Events, and they show up in everyone's subscribed calendars.
- **Admin password reset** (key button on each person in **People**; not on yourself): *Email a link* sends people who have signed in before a reset link that works for 24 hours (their current password keeps working until they use it), and resends the invite to anyone who never signed in. *Set a temporary password* is for someone who can't get to their email: the admin picks one (a readable one is suggested) and hands it over; the person is signed out on every device, earlier emailed links stop working, and they must choose their own password at their next sign-in. The People list marks them *Temporary password* until they do.
- **Students** (`/admin/students`; admins): every student in one list with their registration number, class and parents. Search by name or registration number, filter by class, and switch between *All students*, *No parent account* (students whose parents can't see posts yet) and *No class* (e.g. after their class was deleted; their parents don't see class posts until they get one). Add a student (class required; registration number optional), edit one with the pencil, or remove one. Shows the first 200 matches; search or filter to narrow. **Classes** (`/admin/classes`) is about classes only: add, rename, choose teachers, delete; each card shows its number of students, how many have no parent account, and links to that class's students.
- **Phone tab bar**: at most five tabs, so labels never crowd. Parents: Feed, Messages, Events, Absences, Settings. Teachers: Feed, Messages, Events, Absences and **More** (Dashboard, Students, Settings). Admins: Feed, Dashboard, Events, Absences and **More** (People, Students, Classes, Engagement, Settings). More opens a short menu above the bar; it closes when you pick a page, tap outside or press Escape, and is highlighted while you're on one of its pages. Computers show every page in the sidebar.
- **Students for teachers** (`/students`; teachers, in the nav): a read-only list of the students in the classes they teach, with registration number, class and parents. Same search, class filter and *No parent account* tab as the admin list (no *No class* tab: a teacher's students always have a class). Each parent is a button that opens (or continues) the private conversation with that parent about that child. Only admins can change student details; admins who open `/students` go to their own page.
- **Editing people, classes and students**: the pencil on each row opens an editor. **People**: name, sign-in email, title (staff), and a teacher's classes or a parent's children. **Classes**: rename (names are unique, ignoring case) and choose its teachers. **Students**: name, registration number, class, and parents. Long lists get a search box. Roles can't be changed: remove the person and add them again.
- **Registration numbers**: every student has one, unique within the school (ignoring capitals), e.g. the school's admission number. Type it when adding a student, or leave it blank and the next number is given (1001, 1002, …; numbers are never reused, even after a student is removed or renumbered, and typing a higher all-digit number moves the count on past it). Letters, numbers, spaces and `/ . - _`, up to 30 characters. It shows on the student's row under **Students**, can be searched there, can be changed in the student's editor, can be searched in the children picker, and is a column in permission-slip CSVs. The families CSV import takes an optional `registration_number` column (also `admission_no`, `reg_no`, `student_id`): when given, it decides which existing student a row is about (rows whose number belongs to a differently named student, or that reuse a number within the file, are flagged); when blank, students are matched by name and class as before. Students from before this change were numbered 1001 upwards in the order they were added.
- **Notifications**: new posts are emailed to the people who can see them, and sent as **push notifications** to devices where they've turned those on. Each person chooses *announcements, events, polls and permission requests* (default), *every post*, or *only permission requests*; it applies to email and push alike. Private messages and reminders notify too. See *Push notifications* below.
- **Private messages** (`/messages`): one-to-one threads between a teacher and a parent about a specific child, kept out of the feed. Teachers can message parents of students they teach; parents can message their children's teachers. Only the two participants can read a thread; admins can't. A thread closes (read-only) if the teacher stops teaching the child or the parent is unlinked. Open threads update every few seconds and show "Seen". The other person gets one email per burst of messages (without the message text), and none while they have the thread open. Teachers can set **office hours** under **Settings** (days and times, in the school's time zone): outside them, a parent who opens a conversation with that teacher sees *"Meera is outside office hours … expect a reply tomorrow at 8:00 AM"* with the hours listed, so they don't expect an instant answer. Messages still send and notify as usual; the notice updates itself if the page stays open.
- **Dashboard** (`/dashboard`; admins and teachers, in the nav): the school at a glance for the last 7, 30 or 90 days, for the whole school or one class (teachers: their own classes). Headline numbers: *active parents* (share of parents who used the app in the period), *posts opened* (of the parents each post reached, how many opened it, against the previous period; for teachers, their own posts), posts published, students *away today*, and *never signed in* (admins; opens the engagement list) or *awaiting your reply* (teachers: conversations where a parent wrote last). Charts of parents active per day and students away per day (hover, or focus and use the arrow keys, to read each day; *Show as table* lists every value). A per-class table (parents active, posts opened, students with no parent account, absences reported), permission slips still taking answers, upcoming parent–teacher meetings with slots booked, and recent posts with how many parents opened them. Admins see no message numbers, keeping messages private.
- **Parent engagement** (`/admin/engagement`; admins, from the sidebar or the **People** page): which parents need a nudge. Counts of parents signed in during the last 30 days, never signed in, not seen in 30+ days, and rarely opening posts (under 25% of the posts they could see in the last 30 days, when there were at least 3; opening from an email counts). The list, filterable by those and by class, shows each parent's children, when they were last here (or whether their invite is pending or expired), how many recent posts they opened, and whether they turned notifications down. Admins can *Resend invite* to one parent, *Resend invites* to everyone who never signed in (skipping anyone invited in the last 24 hours), email a parent, or copy the listed emails. "Last seen" is recorded at sign-in and refreshed while people use the app (at most every 10 minutes); for accounts from before it was recorded, it's estimated from what they did.
- **Read receipts**: authors and admins see "Seen by X of Y parents" on each post, who hasn't seen it, and can email those parents a reminder (at most every 12 hours). A post counts as seen after about a second on screen, or when opened from an email.

### Dark mode

- **Settings → Appearance**: *Device* (the default; follows the phone or computer, and switches live when it changes), *Light* or *Dark*. The choice is kept per device in `localStorage` (`sos-theme`), not on the account. Signed-out pages (sign-in, signup) follow the device setting, or the last choice made on that device.
- A small script in the root layout's `<head>` (`THEME_SCRIPT` in `src/lib/theme.ts`) sets the `dark` class on `<html>` before the first paint, so there's no flash of the light theme.
- How it works: `src/app/globals.css` re-points the Tailwind palette inside `.dark` (slate flips light↔dark; the colour tints like `bg-amber-50` become dim tints and their `-700` text becomes light). So most components need no `dark:` classes. Exceptions, when you add UI:
  - White text on a coloured button: use a colour that isn't remapped (`bg-brand-600`, `bg-rose-600`, or a fixed value such as `bg-[#047857]`), or `bg-slate-700/800/900 text-white`, which dark mode turns into a light chip with dark text.
  - Something that must stay dark in both themes (the super-admin header): use fixed values like `bg-[#0f172a]` and `text-white/70`.
  - Charts colour their marks with classes (`fill-*`, `stroke-*`), not hex attributes, so they follow the theme (`src/components/dashboard/time-chart.tsx`).
- Emails and the offline page stay light.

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

A scheduled post *appears* on time by itself (it's just hidden until its publish time). Its *emails* are sent by `publishDuePosts()`, which claims each due post once, so it's safe to run from several places. The day-before meeting reminders (`sendMeetingReminders()`) and timetable change notices (`sendTimetableNotices()`) run alongside it, in the same three places:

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
- `src/lib/platform-auth.ts`, `src/lib/platform-actions.ts`, `src/lib/platform.ts`, `src/app/platform`, `src/components/platform`, `scripts/platform-admin.mjs`: super admin sign-in and the all-schools dashboard
- `src/lib/queries.ts`: reads, including the visibility rules
- `src/lib/actions.ts`: every write, each with its own permission check
- `src/lib/email.ts`: sending (Resend or console) and email templates
- `src/lib/push.ts`, `src/lib/push-actions.ts`: push notifications
- `src/lib/absences.ts`, `src/lib/absence-actions.ts`, `src/lib/absence-meta.ts`: absence reports
- `src/lib/meetings.ts`, `src/lib/meeting-actions.ts`, `src/lib/meeting-notify.ts`, `src/lib/meeting-meta.ts`, `src/components/meeting*.tsx`, `src/app/(app)/meetings`: parent–teacher meeting booking
- `src/lib/poll-actions.ts`, `src/lib/poll-meta.ts`, `src/components/poll.tsx` (queries in `src/lib/queries.ts`): quick polls
- `src/app/(app)/admin/engagement`, `parentEngagement()` in `src/lib/queries.ts`: parent engagement
- `src/components/admin/edit-dialogs.tsx`, `updatePerson` / `updateClass` / `updateStudent` in `src/lib/actions.ts`: editing people, classes and students
- `src/app/(app)/admin/students`, `src/app/(app)/students`, `src/components/students`, `searchStudents()` in `src/lib/queries.ts`: the Students pages (admins manage; teachers read-only)
- `src/app/(app)/dashboard`, `src/lib/dashboard.ts`, `src/components/dashboard`: the staff dashboard
- `src/lib/student-meta.ts`, `assign_registration_number()` in `db/schema.sql`: student registration numbers
- `src/lib/office-hours.ts`, `src/components/messages/office-hours-notice.tsx`: teachers' office hours
- `src/lib/time.ts`: reading a date and time typed in a given time zone
- `src/lib/tokens.ts`, `src/lib/invites.ts`: one-time password links
- `src/lib/timetable.ts` (queries, who may edit), `src/lib/timetable-actions.ts` (add, edit, remove, clash checks, import action), `src/lib/timetable-import.ts` (reading and checking a CSV), `src/lib/timetable-notify.ts` (change notices), `src/components/timetable-import.tsx`, `src/lib/timetable-meta.ts` (shared types and helpers), `src/components/timetable.tsx`, `src/app/(app)/timetable/`: the timetable
- `src/lib/school-calendar.ts`, `src/lib/calendar-actions.ts`, `buildFeed()` in `src/lib/calendar.ts`, `src/app/calendar/[token]/route.ts`, `src/components/school-calendar.tsx`: holidays and the subscribable calendar
- `src/components/admin/reset-password-button.tsx`, `sendPasswordLink` / `setTemporaryPassword` in `src/lib/actions.ts`: admin password reset
- `src/lib/csv-import.ts`: CSV parsing, preview and import
- `src/lib/messages.ts`, `src/lib/message-actions.ts`: private messages
- `src/lib/publish.ts`, `src/instrumentation.ts`, `src/app/api/cron/publish`: sending emails for scheduled posts
- `src/app/(app)/`: feed (in the `(feed)` group, so its loading screen covers only the feed), events and admin pages
- `src/components/skeletons.tsx` and each route's `loading.tsx`: loading screens, shaped like the page that is on its way
- `src/components/`: UI
