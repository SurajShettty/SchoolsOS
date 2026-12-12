"use client";

import { useCallback, useState, useTransition } from "react";
import { CalendarClock, Globe2, Loader2, Pencil, Send, Trash2, Users } from "lucide-react";
import { deletePost, publishNow } from "@/lib/actions";
import type { ScheduledPost } from "@/lib/queries";
import { EditPostDialog } from "./edit-post-dialog";
import { TypeBadge } from "./badges";

/** Posts waiting to go live, shown at the top of the author's (or an admin's) feed. */
export function ScheduledPosts({
  posts,
  viewerId,
}: {
  posts: (ScheduledPost & { when: string })[];
  viewerId: number;
}) {
  return (
    <section aria-label="Scheduled posts" className="card overflow-hidden">
      <h2 className="flex items-center gap-2 border-b border-slate-100 px-5 py-3 text-sm font-semibold text-slate-900">
        <CalendarClock className="h-4 w-4 text-brand-600" /> Scheduled
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">{posts.length}</span>
        <span className="ml-auto text-xs font-normal text-slate-500">Only you{posts.some((p) => p.author.id !== viewerId) ? " and the authors" : ""} can see these until they go live.</span>
      </h2>
      <ul className="divide-y divide-slate-100">
        {posts.map((p) => (
          <ScheduledRow key={p.id} post={p} showAuthor={p.author.id !== viewerId} />
        ))}
      </ul>
    </section>
  );
}

function ScheduledRow({ post, showAuthor }: { post: ScheduledPost & { when: string }; showAuthor: boolean }) {
  const [editing, setEditing] = useState(false);
  const close = useCallback(() => setEditing(false), []);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <li data-scheduled-id={post.id} className={`px-5 py-3.5 ${pending ? "opacity-50" : ""}`}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 font-medium text-brand-700">
          <CalendarClock className="h-3 w-3" /> {post.when}
        </span>
        <TypeBadge type={post.type === "ANNOUNCEMENT" && post.needsConsent ? "PERMISSION" : post.type} />
        <span className="inline-flex items-center gap-1 text-slate-500">
          {post.className ? <Users className="h-3 w-3" /> : <Globe2 className="h-3 w-3" />}
          {post.className ?? "Whole school"}
        </span>
        {showAuthor && <span className="text-slate-500">· by {post.author.name}</span>}
      </div>
      <p className="mt-1.5 line-clamp-2 text-sm text-slate-700">
        {post.title && <span className="font-medium text-slate-900">{post.title} · </span>}
        {post.body}
      </p>
      <div className="mt-2 flex flex-wrap gap-1">
        <button
          onClick={() =>
            start(async () => {
              setError(null);
              const res = await publishNow(post.id);
              if (res.error) setError(res.error);
            })
          }
          disabled={pending}
          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-brand-700 hover:bg-brand-50"
        >
          {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />} Publish now
        </button>
        <button
          onClick={() => setEditing(true)}
          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
        >
          <Pencil className="h-3.5 w-3.5" /> Edit or reschedule
        </button>
        <button
          onClick={() => confirm("Delete this scheduled post? It won't be published.") && start(() => deletePost(post.id))}
          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-rose-50 hover:text-rose-600"
        >
          <Trash2 className="h-3.5 w-3.5" /> Delete
        </button>
      </div>
      {error && <p className="mt-1 text-xs text-rose-600">{error}</p>}
      {editing && (
        <EditPostDialog
          post={{
            id: post.id,
            type: post.type,
            title: post.title,
            body: post.body,
            image: post.image,
            eventAt: post.eventAt,
            eventEndAt: post.eventEndAt,
            eventLocation: post.eventLocation,
            respondBy: post.respondBy,
            needsConsent: post.needsConsent,
            className: post.className,
            publishAt: post.publishAt,
          }}
          onClose={close}
        />
      )}
    </li>
  );
}
