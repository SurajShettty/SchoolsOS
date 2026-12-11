import { MapPin, Pin, Users, Globe2, Clock } from "lucide-react";
import type { CurrentUser } from "@/lib/auth";
import type { PostView } from "@/lib/queries";
import { eventParts, timeAgo } from "@/lib/format";
import { Avatar } from "./avatar";
import { RoleBadge, TypeBadge } from "./badges";
import { PostFooter } from "./post-footer";
import { PostMenu } from "./post-menu";
import { ReceiptButton } from "./receipts";

export function PostCard({
  post,
  viewer,
  receipt,
}: {
  post: PostView;
  viewer: CurrentUser;
  /** Parent read counts; only passed when the viewer may see them (author or admin). */
  receipt?: { seen: number; total: number };
}) {
  const canDelete = viewer.role === "ADMIN" || viewer.id === post.author.id;
  const canPin = viewer.role === "ADMIN";
  const canEdit = viewer.role !== "PARENT" && canDelete;
  const ev = post.eventAt ? eventParts(post.eventAt) : null;

  return (
    <article data-post-id={post.id} className={`card overflow-hidden ${post.pinned ? "ring-1 ring-brand-100" : ""}`}>
      {post.pinned && (
        <div className="flex items-center gap-1.5 bg-brand-50/70 px-5 py-2 text-xs font-medium text-brand-700">
          <Pin className="h-3.5 w-3.5" /> Pinned by the school
        </div>
      )}

      <div className="p-4 sm:p-5">
        <header className="flex items-start gap-3">
          <Avatar name={post.author.name} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-semibold text-slate-900">{post.author.name}</span>
              <RoleBadge role={post.author.role} />
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-slate-500">
              {post.author.title && <span>{post.author.title}</span>}
              {post.author.title && <span aria-hidden>·</span>}
              <span className="inline-flex items-center gap-1">
                {post.className ? <Users className="h-3 w-3" /> : <Globe2 className="h-3 w-3" />}
                {post.className ?? "Whole school"}
              </span>
              <span aria-hidden>·</span>
              <time dateTime={post.createdAt}>{timeAgo(post.createdAt)}</time>
              {post.editedAt && (
                <span title={`Edited ${new Date(post.editedAt).toUTCString()}`}>· Edited</span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1">
            <TypeBadge type={post.type} />
            {(canDelete || canPin) && (
              <PostMenu
                postId={post.id}
                pinned={post.pinned}
                canDelete={canDelete}
                canPin={canPin}
                editable={
                  canEdit
                    ? {
                        id: post.id,
                        type: post.type,
                        title: post.title,
                        body: post.body,
                        image: post.image,
                        eventAt: post.eventAt,
                        eventLocation: post.eventLocation,
                        className: post.className,
                      }
                    : undefined
                }
              />
            )}
          </div>
        </header>

        <div className="mt-4">
          {post.title && <h3 className="text-[17px] font-semibold tracking-tight text-slate-900">{post.title}</h3>}
          <p className={`whitespace-pre-wrap text-[15px] leading-relaxed text-slate-700 ${post.title ? "mt-1.5" : ""}`}>
            {post.body}
          </p>
        </div>

        {ev && (
          <div className="mt-4 flex items-center gap-4 rounded-xl border border-emerald-100 bg-emerald-50/50 p-3">
            <div className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl bg-white text-center shadow-sm ring-1 ring-emerald-100">
              <span className="text-[10px] font-semibold tracking-wider text-emerald-600">{ev.month}</span>
              <span className="text-xl leading-none font-semibold text-slate-900">{ev.day}</span>
            </div>
            <div className="min-w-0 text-sm">
              <p className="flex items-center gap-1.5 font-medium text-slate-900">
                <Clock className="h-3.5 w-3.5 text-slate-400" />
                {ev.weekday}, {ev.time}
              </p>
              {post.eventLocation && (
                <p className="mt-1 flex items-center gap-1.5 text-slate-600">
                  <MapPin className="h-3.5 w-3.5 text-slate-400" />
                  {post.eventLocation}
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {post.image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={post.image} alt="" className="max-h-[480px] w-full border-y border-slate-100 object-cover" loading="lazy" />
      )}

      {receipt && receipt.total > 0 && <ReceiptButton postId={post.id} seen={receipt.seen} total={receipt.total} />}

      <PostFooter
        postId={post.id}
        likeCount={post.likeCount}
        likedByMe={post.likedByMe}
        viewer={{ id: viewer.id, name: viewer.name, isAdmin: viewer.role === "ADMIN" }}
        comments={post.comments.map((c) => ({ ...c, ago: timeAgo(c.createdAt) }))}
      />
    </article>
  );
}
