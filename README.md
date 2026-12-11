# SchoolsOS

A central feed for a school community. Admins and teachers post announcements, events and class updates; parents see what's relevant to their children.

## Run it

```bash
npm install
npm run dev
```

Open http://localhost:3000. On first start a demo school is created in `data/schoolsos.db`.

| Role    | Email                  | Password      |
|---------|------------------------|---------------|
| Admin   | admin@greenwood.edu    | password123   |
| Teacher | meera@greenwood.edu    | password123   |
| Parent  | parent@greenwood.edu   | password123   |

To start over, stop the server and delete the `data/` folder.

## Who sees what

- **Admin**: sees every post; posts to the whole school or any class; pins posts; deletes any post or comment; manages people, classes and students.
- **Teacher**: sees whole-school posts and posts for the classes they teach; posts to those classes or to the whole school.
- **Parent**: sees whole-school posts and posts for their children's classes; can like and comment.

## Stack

Next.js 16 (App Router, Server Actions), TypeScript, Tailwind CSS v4, SQLite through Node's built-in `node:sqlite` (Node 22.13+), cookie sessions with bcrypt-hashed passwords. Uploaded images are stored in `data/uploads` and served only to signed-in users.

## Code map

- `src/lib/db.ts`: schema and demo seed
- `src/lib/auth.ts`: sessions, `requireUser()`
- `src/lib/queries.ts`: reads, including the visibility rules
- `src/lib/actions.ts`: every write, each with its own permission check
- `src/app/(app)/`: feed, events and admin pages
- `src/components/`: UI
