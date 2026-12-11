"use client";

import { useActionState, useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { Heart, MessageCircle, SendHorizontal, Trash2 } from "lucide-react";
import { addComment, deleteComment, toggleLike, type FormState } from "@/lib/actions";
import type { CommentView } from "@/lib/queries";
import { Avatar } from "./avatar";
import { keepValues } from "@/lib/keep-values";

type Comment = CommentView & { ago: string };

export function PostFooter({
  postId,
  likeCount,
  likedByMe,
  viewer,
  comments,
}: {
  postId: number;
  likeCount: number;
  likedByMe: boolean;
  viewer: { id: number; name: string; isAdmin: boolean };
  comments: Comment[];
}) {
  const [, startTransition] = useTransition();
  const [like, setLike] = useOptimistic(
    { count: likeCount, liked: likedByMe },
    (s) => ({ count: s.count + (s.liked ? -1 : 1), liked: !s.liked }),
  );
  const [showAll, setShowAll] = useState(false);
  const [composing, setComposing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const [state, action, pending] = useActionState<FormState, FormData>(addComment.bind(null, postId), {});
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state.ok, state.at]);

  const visible = showAll ? comments : comments.slice(-2);
  const hidden = comments.length - visible.length;

  return (
    <div className="border-t border-slate-100">
      <div className="flex items-center gap-1 px-2 py-1.5 sm:px-3">
        <button
          onClick={() =>
            startTransition(async () => {
              setLike(null);
              await toggleLike(postId);
            })
          }
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition hover:bg-slate-50 ${
            like.liked ? "text-rose-600" : "text-slate-500"
          }`}
          aria-pressed={like.liked}
        >
          <Heart className={`h-[18px] w-[18px] ${like.liked ? "fill-current" : ""}`} />
          {like.count > 0 ? like.count : "Like"}
        </button>
        <button
          onClick={() => {
            setComposing(true);
            setTimeout(() => inputRef.current?.focus(), 0);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-500 transition hover:bg-slate-50"
        >
          <MessageCircle className="h-[18px] w-[18px]" />
          {comments.length > 0 ? comments.length : "Comment"}
        </button>
      </div>

      {(comments.length > 0 || composing) && (
        <div className="space-y-3 bg-slate-50/60 px-4 py-4 sm:px-5">
          {hidden > 0 && (
            <button onClick={() => setShowAll(true)} className="text-xs font-medium text-slate-500 hover:text-slate-800">
              View {hidden} earlier {hidden === 1 ? "comment" : "comments"}
            </button>
          )}
          {visible.map((c) => (
            <CommentItem key={c.id} comment={c} canDelete={viewer.isAdmin || viewer.id === c.author.id} />
          ))}

          <form ref={formRef} onSubmit={keepValues(action)} className="flex items-center gap-2 pt-1">
            <Avatar name={viewer.name} size="sm" />
            <div className="relative flex-1">
              <input
                ref={inputRef}
                name="body"
                maxLength={1000}
                autoComplete="off"
                placeholder="Write a comment…"
                className="input rounded-full py-2 pr-10"
              />
              <button
                disabled={pending}
                className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded-full p-1.5 text-brand-600 hover:bg-brand-50 disabled:opacity-50"
                aria-label="Send comment"
              >
                <SendHorizontal className="h-4 w-4" />
              </button>
            </div>
          </form>
          {state.error && <p className="pl-10 text-xs text-rose-600">{state.error}</p>}
        </div>
      )}
    </div>
  );
}

function CommentItem({ comment, canDelete }: { comment: Comment; canDelete: boolean }) {
  const [pending, start] = useTransition();
  return (
    <div className={`group flex gap-2 ${pending ? "opacity-50" : ""}`}>
      <Avatar name={comment.author.name} size="sm" />
      <div className="min-w-0 flex-1">
        <div className="inline-block max-w-full rounded-2xl bg-white px-3.5 py-2 ring-1 ring-slate-200/70">
          <p className="text-xs font-semibold text-slate-900">{comment.author.name}</p>
          <p className="text-sm whitespace-pre-wrap text-slate-700">{comment.body}</p>
        </div>
        <div className="mt-1 flex items-center gap-3 pl-3 text-[11px] text-slate-400">
          <span>{comment.ago}</span>
          {canDelete && (
            <button
              onClick={() => start(() => deleteComment(comment.id))}
              className="inline-flex items-center gap-1 opacity-0 transition group-hover:opacity-100 hover:text-rose-600 focus:opacity-100"
            >
              <Trash2 className="h-3 w-3" /> Delete
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
