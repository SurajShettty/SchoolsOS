-- SchoolsOS schema (Postgres / Supabase). Safe to run more than once.

create table if not exists schools (
  id integer generated always as identity primary key,
  name text not null,
  tagline text
);

-- When the school signed up (existing schools get the time this column was added).
alter table schools add column if not exists created_at timestamptz not null default now();

create table if not exists users (
  id integer generated always as identity primary key,
  school_id integer not null references schools(id) on delete cascade,
  name text not null,
  email text not null,
  password_hash text not null,
  role text not null check (role in ('ADMIN','TEACHER','PARENT')),
  title text,
  created_at timestamptz not null default now()
);
create unique index if not exists users_email_key on users (lower(email));

create table if not exists sessions (
  token text primary key,
  user_id integer not null references users(id) on delete cascade,
  expires_at timestamptz not null
);
create index if not exists sessions_user_idx on sessions (user_id);

create table if not exists classes (
  id integer generated always as identity primary key,
  school_id integer not null references schools(id) on delete cascade,
  name text not null
);
create unique index if not exists classes_name_key on classes (school_id, lower(name));

create table if not exists teacher_classes (
  teacher_id integer not null references users(id) on delete cascade,
  class_id integer not null references classes(id) on delete cascade,
  primary key (teacher_id, class_id)
);

create table if not exists students (
  id integer generated always as identity primary key,
  school_id integer not null references schools(id) on delete cascade,
  class_id integer references classes(id) on delete set null,
  name text not null
);

-- Registration number: the school's own id for a student, unique within the school (ignoring case).
-- Left blank, the school's next number is assigned (from 1001). Numbers are never reused, even after a
-- student is removed or renumbered; a typed all-digit number above the counter moves it on.
alter table students add column if not exists registration_number text;
update students s set registration_number = (b.base + b.rn)::text
from (
  select st.id, row_number() over (partition by st.school_id order by st.id) as rn,
    coalesce((select max(x.registration_number::bigint) from students x
              where x.school_id = st.school_id and x.registration_number ~ '^[0-9]{1,15}$'), 1000) as base
  from students st where st.registration_number is null or btrim(st.registration_number) = ''
) b
where s.id = b.id;
alter table students alter column registration_number set not null;
create unique index if not exists students_registration_key on students (school_id, lower(registration_number));
alter table schools add column if not exists last_registration_number bigint not null default 1000;
update schools sc set last_registration_number = greatest(sc.last_registration_number,
  coalesce((select max(st.registration_number::bigint) from students st
            where st.school_id = sc.id and st.registration_number ~ '^[0-9]{1,15}$'), 0));

create or replace function assign_registration_number() returns trigger
language plpgsql set search_path = public as $$
begin
  new.registration_number := nullif(btrim(new.registration_number), '');
  if new.registration_number is null then
    -- The school row's lock makes students added at the same time take turns.
    update schools sc set last_registration_number = greatest(sc.last_registration_number,
        coalesce((select max(st.registration_number::bigint) from students st
                  where st.school_id = sc.id and st.registration_number ~ '^[0-9]{1,15}$'), 0)) + 1
      where sc.id = new.school_id
      returning sc.last_registration_number::text into new.registration_number;
  end if;
  return new;
end $$;
drop trigger if exists students_registration_number on students;
create trigger students_registration_number before insert on students
  for each row execute function assign_registration_number();

create table if not exists parent_students (
  parent_id integer not null references users(id) on delete cascade,
  student_id integer not null references students(id) on delete cascade,
  primary key (parent_id, student_id)
);

create table if not exists posts (
  id integer generated always as identity primary key,
  school_id integer not null references schools(id) on delete cascade,
  author_id integer not null references users(id) on delete cascade,
  class_id integer references classes(id) on delete cascade,
  type text not null check (type in ('UPDATE','ANNOUNCEMENT','EVENT','PERMISSION')),
  title text,
  body text not null,
  image text,
  event_at timestamptz,
  event_location text,
  pinned boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists posts_feed_idx on posts (school_id, pinned desc, created_at desc);

-- One reaction per person per post: 👍 like, 👏 clap, ❤️ heart, 🎉 party.
create table if not exists post_reactions (
  post_id integer not null references posts(id) on delete cascade,
  user_id integer not null references users(id) on delete cascade,
  reaction text not null check (reaction in ('like','clap','heart','party')),
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

-- Likes used to be a single heart: carry them over as ❤️, then retire the old table.
do $$
begin
  if to_regclass('public.post_likes') is not null then
    insert into post_reactions (post_id, user_id, reaction)
      select post_id, user_id, 'heart' from post_likes
      on conflict do nothing;
    drop table post_likes;
  end if;
end $$;

create table if not exists comments (
  id integer generated always as identity primary key,
  post_id integer not null references posts(id) on delete cascade,
  user_id integer not null references users(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists comments_post_idx on comments (post_id, created_at);

-- ---------- Accounts: invites, password resets, notification preferences ----------

alter table users add column if not exists must_change_password boolean not null default false;
alter table users add column if not exists notify text not null default 'important';
do $$ begin
  alter table users add constraint users_notify_check check (notify in ('all','important','none'));
exception when duplicate_object then null; end $$;

-- One-time links for "set your password" invites and password resets. Only a hash of the token is stored.
create table if not exists password_tokens (
  token_hash text primary key,
  user_id integer not null references users(id) on delete cascade,
  purpose text not null check (purpose in ('invite','reset')),
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists password_tokens_user_idx on password_tokens (user_id);

-- ---------- Read receipts ----------

create table if not exists post_reads (
  post_id integer not null references posts(id) on delete cascade,
  user_id integer not null references users(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
alter table posts add column if not exists last_reminder_at timestamptz;
alter table posts add column if not exists edited_at timestamptz;

-- ---------- Outgoing email log (no message bodies: they can contain sign-in links) ----------

create table if not exists email_log (
  id integer generated always as identity primary key,
  school_id integer references schools(id) on delete cascade,
  to_email text not null,
  subject text not null,
  kind text not null,
  status text not null,
  error text,
  created_at timestamptz not null default now()
);
create index if not exists email_log_created_idx on email_log (created_at desc);

-- ---------- Private messages: one thread per teacher + parent + child ----------

create table if not exists conversations (
  id integer generated always as identity primary key,
  school_id integer not null references schools(id) on delete cascade,
  student_id integer not null references students(id) on delete cascade,
  teacher_id integer not null references users(id) on delete cascade,
  parent_id integer not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  last_message_at timestamptz,
  teacher_read_at timestamptz,
  parent_read_at timestamptz,
  unique (student_id, teacher_id, parent_id)
);
create index if not exists conversations_teacher_idx on conversations (teacher_id, last_message_at desc);
create index if not exists conversations_parent_idx on conversations (parent_id, last_message_at desc);

create table if not exists messages (
  id integer generated always as identity primary key,
  conversation_id integer not null references conversations(id) on delete cascade,
  sender_id integer not null references users(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists messages_conversation_idx on messages (conversation_id, id);

-- ---------- Event RSVPs ----------

create table if not exists event_rsvps (
  post_id integer not null references posts(id) on delete cascade,
  user_id integer not null references users(id) on delete cascade,
  status text not null check (status in ('going','not_going')),
  updated_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

-- Permission slips: posts that ask each child's parents for a yes or no (see needs_consent below).
-- The allowed post types are set once, further down, so re-running this file never narrows them.
alter table posts add column if not exists respond_by timestamptz;
alter table posts add column if not exists consent_reminder_at timestamptz;

-- Scheduled posts: created_at is when a post goes live, so one in the future is scheduled
-- and hidden until then. notified_at is set once its emails have been sent.
alter table posts add column if not exists notified_at timestamptz;
update posts set notified_at = created_at where notified_at is null and created_at <= now();
create index if not exists posts_due_idx on posts (created_at) where notified_at is null;
-- The poster's IANA time zone, so event times and reply-by dates display in it.
alter table posts add column if not exists time_zone text;

-- One answer per child per slip. Any linked parent can answer; the latest answer stands.
create table if not exists consent_responses (
  post_id integer not null references posts(id) on delete cascade,
  student_id integer not null references students(id) on delete cascade,
  answer text not null check (answer in ('yes','no')),
  parent_id integer references users(id) on delete set null,
  answered_at timestamptz not null default now(),
  primary key (post_id, student_id)
);

-- Events can ask parents for permission too. Permission slips always do.
alter table posts add column if not exists needs_consent boolean not null default false;
update posts set needs_consent = true where type = 'PERMISSION' and not needs_consent;

-- Push notifications: one row per device that turned them on. Each is tied to the sign-in
-- session it was made in, so signing out (or that session ending) stops them on that device;
-- signing back in as the same person there picks them up again.
create table if not exists push_subscriptions (
  endpoint text primary key,
  user_id integer not null references users(id) on delete cascade,
  session_token text references sessions(token) on delete set null,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on push_subscriptions (user_id);

-- The school's IANA time zone: "today" for absences is today there. New schools take the
-- founder's browser zone; older ones take the zone most of their posts were written in.
alter table schools add column if not exists time_zone text;
update schools s set time_zone = coalesce(
  (select p.time_zone from posts p where p.school_id = s.id and p.time_zone is not null
   group by p.time_zone order by count(*) desc limit 1), 'UTC')
where time_zone is null;

-- Absence reports: a parent says their child is away, arriving late or leaving early.
-- Dates are school-local calendar days; at_time ("HH:MM", school time) is for late or early.
-- Class teachers and admins see them and can mark them seen, which the parent then sees.
create table if not exists absences (
  id integer generated always as identity primary key,
  school_id integer not null references schools(id) on delete cascade,
  student_id integer not null references students(id) on delete cascade,
  reported_by integer references users(id) on delete set null,
  kind text not null check (kind in ('absent','late','early')),
  start_date date not null,
  end_date date not null,
  at_time text check (at_time ~ '^[0-2][0-9]:[0-5][0-9]$'),
  reason text not null check (reason in ('sick','appointment','family','other')),
  note text check (length(note) <= 500),
  created_at timestamptz not null default now(),
  seen_by integer references users(id) on delete set null,
  seen_at timestamptz,
  check (end_date >= start_date)
);
create index if not exists absences_student_idx on absences (student_id, start_date);
create index if not exists absences_school_idx on absences (school_id, end_date);

-- Parent–teacher meetings: a teacher (or admin) offers time slots for one class and each
-- child's parents book one. A slot holds at most one child; a child holds at most one slot
-- per meeting. reminder_at limits "remind parents who haven't booked" to every 12 hours.
create table if not exists meetings (
  id integer generated always as identity primary key,
  school_id integer not null references schools(id) on delete cascade,
  class_id integer not null references classes(id) on delete cascade,
  organizer_id integer not null references users(id) on delete cascade,
  title text not null check (length(title) between 3 and 120),
  location text check (length(location) <= 200),
  note text check (length(note) <= 1000),
  slot_minutes integer not null check (slot_minutes between 5 and 120),
  created_at timestamptz not null default now(),
  reminder_at timestamptz
);
create index if not exists meetings_class_idx on meetings (class_id);

create table if not exists meeting_slots (
  id integer generated always as identity primary key,
  meeting_id integer not null references meetings(id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  student_id integer references students(id) on delete set null,
  booked_by integer references users(id) on delete set null,
  booked_at timestamptz,
  -- When the day-before reminder went to the family that booked it.
  reminded_at timestamptz,
  unique (meeting_id, starts_at),
  check (ends_at > starts_at)
);
create unique index if not exists meeting_slots_one_per_child on meeting_slots (meeting_id, student_id) where student_id is not null;
create index if not exists meeting_slots_due_idx on meeting_slots (starts_at) where student_id is not null and reminded_at is null;

-- ---------- Quick polls ----------
-- A POLL post asks a question (its title) with 2 to 6 options. Anyone who can see it votes,
-- except its author: one option, or several when poll_multi. Votes can change until it closes.
alter table posts drop constraint if exists posts_type_check;
alter table posts add constraint posts_type_check check (type in ('UPDATE','ANNOUNCEMENT','EVENT','PERMISSION','POLL'));
alter table posts add column if not exists poll_multi boolean not null default false;
alter table posts add column if not exists poll_closes_at timestamptz;

create table if not exists poll_options (
  id serial primary key,
  post_id integer not null references posts(id) on delete cascade,
  position smallint not null,
  label text not null check (length(label) between 1 and 80),
  unique (post_id, position)
);

create table if not exists poll_votes (
  post_id integer not null references posts(id) on delete cascade,
  option_id integer not null references poll_options(id) on delete cascade,
  user_id integer not null references users(id) on delete cascade,
  voted_at timestamptz not null default now(),
  primary key (option_id, user_id)
);
create index if not exists poll_votes_post_user_idx on poll_votes (post_id, user_id);

-- Permission is no longer its own post type: announcements and events ask for it instead.
-- Old permission slips become announcements that ask; their answers are kept.
update posts set type = 'ANNOUNCEMENT', needs_consent = true where type = 'PERMISSION';

-- ---------- Engagement ----------
-- When someone last used SchoolsOS (set at sign-in, refreshed while they use it), so admins
-- can see parents who never signed in or have stopped coming. For people from before this was
-- recorded, estimate it from what they did: opening posts, comments, messages, answers, sign-ins.
alter table users add column if not exists last_seen_at timestamptz;
update users u set last_seen_at = x.seen
from (
  select u2.id, greatest(
    (select max(read_at) from post_reads r where r.user_id = u2.id),
    (select max(created_at) from comments c where c.user_id = u2.id),
    (select max(created_at) from messages m where m.sender_id = u2.id),
    (select max(answered_at) from consent_responses cr where cr.parent_id = u2.id),
    (select max(used_at) from password_tokens t where t.user_id = u2.id),
    (select max(expires_at) - interval '30 days' from sessions se where se.user_id = u2.id)
  ) as seen
  from users u2 where u2.last_seen_at is null
) x
where u.id = x.id and x.seen is not null;

-- Teachers' office hours for messages ({"days":[1..5],"start":"08:00","end":"16:00"}, in the
-- school's time zone). Outside them, parents are told when to expect a reply. Null: none set.
alter table users add column if not exists office_hours jsonb;

-- Events can have an end time (optional; without one, calendars show an hour). At most 14 days long.
alter table posts add column if not exists event_end_at timestamptz;
do $$ begin
  alter table posts add constraint posts_event_end_check
    check (event_end_at is null or (event_at is not null and event_end_at > event_at and event_end_at <= event_at + interval '14 days'));
exception when duplicate_object then null; end $$;

-- ---------- School calendar ----------
-- Holidays: whole days the school is closed (an inclusive date range; one day when both match).
create table if not exists holidays (
  id integer generated always as identity primary key,
  school_id integer not null references schools(id) on delete cascade,
  name text not null check (length(name) between 2 and 80),
  starts_on date not null,
  ends_on date not null,
  created_by integer references users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on and ends_on - starts_on <= 366)
);
create index if not exists holidays_school_idx on holidays (school_id, starts_on);

-- A private calendar address per person (Google / Apple / Outlook subscribe to it). Calendar
-- apps fetch it without signing in, so the secret token in the URL is the only key; it only
-- reads what that person can see, and they can reset it from the Events page.
create table if not exists calendar_feeds (
  user_id integer primary key references users(id) on delete cascade,
  token text not null unique,
  created_at timestamptz not null default now(),
  last_fetched_at timestamptz
);

-- ---------- Timetable ----------
-- A class's weekly timetable: one row per period (or break) on one weekday, in the school's local
-- time. The teacher is optional (breaks, assemblies). Overlaps within a class, and a teacher in two
-- places at once, are refused by the app (see src/lib/timetable-actions.ts).
create table if not exists timetable_periods (
  id integer generated always as identity primary key,
  school_id integer not null references schools(id) on delete cascade,
  class_id integer not null references classes(id) on delete cascade,
  day smallint not null check (day between 0 and 6), -- 0 = Sunday … 6 = Saturday
  starts_at time not null,
  ends_at time not null,
  subject text not null check (length(subject) between 1 and 60),
  teacher_id integer references users(id) on delete set null,
  room text check (room is null or length(room) <= 40),
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index if not exists timetable_class_idx on timetable_periods (class_id, day, starts_at);
create index if not exists timetable_teacher_idx on timetable_periods (teacher_id, day, starts_at) where teacher_id is not null;

-- Telling people about timetable changes. Edits come in bursts (an admin building a week, an import),
-- so a class's changes are announced once, a while after the last one: `snapshot` is the timetable as
-- last announced (or as it was before the first change), `changed_at` the last change not yet
-- announced (null when none), `changed_by` who made them (they aren't told about their own changes).
create table if not exists timetable_notices (
  class_id integer primary key references classes(id) on delete cascade,
  school_id integer not null references schools(id) on delete cascade,
  snapshot jsonb not null default '[]',
  changed_at timestamptz,
  changed_by integer[] not null default '{}',
  notified_at timestamptz
);
create index if not exists timetable_notices_due_idx on timetable_notices (changed_at) where changed_at is not null;

-- ---------- Platform (super admin) ----------
-- The people who run SchoolsOS itself. They sit above every school, so they are not users of
-- any school: their own accounts, sessions (only a hash of the token is stored) and sign-in log.
-- Add one with: npm run platform:add-admin -- you@example.com "Your Name"
create table if not exists platform_admins (
  id integer generated always as identity primary key,
  name text not null,
  email text not null,
  password_hash text not null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz
);
create unique index if not exists platform_admins_email_key on platform_admins (lower(email));

create table if not exists platform_sessions (
  token_hash text primary key,
  admin_id integer not null references platform_admins(id) on delete cascade,
  expires_at timestamptz not null
);
create index if not exists platform_sessions_admin_idx on platform_sessions (admin_id);

-- Every sign-in try, so repeated wrong passwords lock that email out for a while.
create table if not exists platform_login_attempts (
  id bigint generated always as identity primary key,
  email text not null,
  succeeded boolean not null,
  created_at timestamptz not null default now()
);
create index if not exists platform_login_attempts_idx on platform_login_attempts (lower(email), created_at desc);

-- Supabase exposes the public schema through its Data API. The app talks to Postgres
-- directly, so turn on row level security with no policies: that API can read nothing.
alter table schools enable row level security;
alter table users enable row level security;
alter table sessions enable row level security;
alter table classes enable row level security;
alter table teacher_classes enable row level security;
alter table students enable row level security;
alter table parent_students enable row level security;
alter table posts enable row level security;
alter table post_reactions enable row level security;
alter table comments enable row level security;
alter table password_tokens enable row level security;
alter table post_reads enable row level security;
alter table email_log enable row level security;
alter table conversations enable row level security;
alter table messages enable row level security;
alter table event_rsvps enable row level security;
alter table consent_responses enable row level security;
alter table push_subscriptions enable row level security;
alter table absences enable row level security;
alter table meetings enable row level security;
alter table meeting_slots enable row level security;
alter table poll_options enable row level security;
alter table poll_votes enable row level security;
alter table platform_admins enable row level security;
alter table platform_sessions enable row level security;
alter table platform_login_attempts enable row level security;
alter table holidays enable row level security;
alter table calendar_feeds enable row level security;
alter table timetable_periods enable row level security;
alter table timetable_notices enable row level security;
