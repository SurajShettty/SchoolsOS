-- SchoolsOS schema (Postgres / Supabase). Safe to run more than once.

create table if not exists schools (
  id integer generated always as identity primary key,
  name text not null,
  tagline text
);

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
  type text not null check (type in ('UPDATE','ANNOUNCEMENT','EVENT')),
  title text,
  body text not null,
  image text,
  event_at timestamptz,
  event_location text,
  pinned boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists posts_feed_idx on posts (school_id, pinned desc, created_at desc);

create table if not exists post_likes (
  post_id integer not null references posts(id) on delete cascade,
  user_id integer not null references users(id) on delete cascade,
  primary key (post_id, user_id)
);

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
alter table post_likes enable row level security;
alter table comments enable row level security;
alter table password_tokens enable row level security;
alter table post_reads enable row level security;
alter table email_log enable row level security;
alter table conversations enable row level security;
alter table messages enable row level security;
