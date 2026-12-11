"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { MoreHorizontal, Pencil, Pin, PinOff, Trash2 } from "lucide-react";
import { deletePost, togglePin } from "@/lib/actions";
import { EditPostDialog, type EditablePost } from "./edit-post-dialog";

export function PostMenu({
  postId,
  pinned,
  canDelete,
  canPin,
  editable,
}: {
  postId: number;
  pinned: boolean;
  canDelete: boolean;
  canPin: boolean;
  /** Present when the viewer may edit the post. */
  editable?: EditablePost;
}) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const closeEditor = useCallback(() => setEditing(false), []);
  const [pending, start] = useTransition();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        disabled={pending}
        className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
        aria-label="Post options"
        aria-expanded={open}
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>
      {editing && editable && <EditPostDialog post={editable} onClose={closeEditor} />}
      {open && (
        <div className="absolute right-0 z-20 mt-1 w-44 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
          {editable && (
            <button
              onClick={() => {
                setOpen(false);
                setEditing(true);
              }}
              className="flex w-full items-center gap-2 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
            >
              <Pencil className="h-4 w-4" />
              Edit post
            </button>
          )}
          {canPin && (
            <button
              onClick={() => {
                setOpen(false);
                start(() => togglePin(postId));
              }}
              className="flex w-full items-center gap-2 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
            >
              {pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
              {pinned ? "Unpin" : "Pin to top"}
            </button>
          )}
          {canDelete && (
            <button
              onClick={() => {
                setOpen(false);
                if (confirm("Delete this post? This can't be undone.")) start(() => deletePost(postId));
              }}
              className="flex w-full items-center gap-2 px-3 py-2 text-sm text-rose-600 hover:bg-rose-50"
            >
              <Trash2 className="h-4 w-4" />
              Delete post
            </button>
          )}
        </div>
      )}
    </div>
  );
}
