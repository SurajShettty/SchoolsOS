"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { CalendarClock, Globe2, ImagePlus, Loader2, MapPin, Undo2, Users, X } from "lucide-react";
import { updatePost, type FormState } from "@/lib/actions";
import { keepValues } from "@/lib/keep-values";
import { TimeZoneInput } from "./time-zone-input";
import type { PostType } from "@/lib/queries";
import { TYPE_META } from "./badges";

export type EditablePost = {
  id: number;
  type: PostType;
  title: string | null;
  body: string;
  image: string | null;
  eventAt: string | null;
  eventEndAt?: string | null;
  eventLocation: string | null;
  respondBy: string | null;
  /** Asks parents for a yes or no (permission slips, and events that ask). */
  needsConsent: boolean;
  className: string | null;
  /** Set while the post is still scheduled. */
  publishAt?: string | null;
};

/** ISO timestamp -> value for <input type="datetime-local"> in the viewer's time zone. */
function toLocalInput(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** ISO timestamp -> value for <input type="date"> in the viewer's time zone. */
const toLocalDate = (iso: string | null) => toLocalInput(iso).slice(0, 10);

export function EditPostDialog({ post, onClose }: { post: EditablePost; onClose: () => void }) {
  const [state, action, pending] = useActionState<FormState, FormData>(updatePost.bind(null, post.id), {});
  const [removeImage, setRemoveImage] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (state.ok) onClose();
  }, [state.ok, state.at, onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !pending && onClose();
    document.addEventListener("keydown", onKey);
    const el = bodyRef.current;
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, pending]);

  const { label, icon: TypeIcon } = TYPE_META[post.type];
  const shownImage = preview ?? (removeImage ? null : post.image);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/30 backdrop-blur-[2px] sm:items-center sm:p-4" onClick={() => !pending && onClose()}>
      <form
        onSubmit={keepValues(action)}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Edit post"
        className="flex max-h-[92vh] w-full flex-col rounded-t-2xl bg-white shadow-xl sm:max-w-xl sm:rounded-2xl"
      >
        <TimeZoneInput />
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 className="font-semibold text-slate-900">{post.publishAt ? "Edit scheduled post" : "Edit post"}</h2>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 font-medium text-slate-600">
              <TypeIcon className="h-3.5 w-3.5" /> {label}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 font-medium text-slate-600">
              {post.className ? <Users className="h-3.5 w-3.5" /> : <Globe2 className="h-3.5 w-3.5" />}
              {post.className ?? "Whole school"}
            </span>
            <span>Type and audience can&apos;t be changed.</span>
          </div>

          {post.publishAt && (
            <div className="rounded-xl bg-brand-50/60 p-3">
              <label className="label" htmlFor={`edit-publish-${post.id}`}>Publish at</label>
              <input
                id={`edit-publish-${post.id}`}
                name="publishAt"
                type="datetime-local"
                required
                defaultValue={toLocalInput(post.publishAt)}
                className="input max-w-64"
              />
              <p className="mt-1.5 text-xs text-slate-500">Families get it, and its emails, at this time.</p>
            </div>
          )}

          {post.type !== "UPDATE" && (
            <div>
              <label className="label" htmlFor={`edit-title-${post.id}`}>
                {post.type === "EVENT" ? "Event name" : post.needsConsent ? "What you need permission for" : post.type === "POLL" ? "Question" : "Headline"}
              </label>
              <input
                id={`edit-title-${post.id}`}
                name="title"
                defaultValue={post.title ?? ""}
                required={post.type === "EVENT" || post.type === "POLL" || post.needsConsent}
                maxLength={120}
                className="input font-medium"
              />
            </div>
          )}

          <div>
            <label className="label" htmlFor={`edit-body-${post.id}`}>
              {post.type === "POLL" ? <>Details <span className="font-normal text-slate-400">(optional)</span></> : "Post"}
            </label>
            <textarea
              ref={bodyRef}
              id={`edit-body-${post.id}`}
              name="body"
              defaultValue={post.body}
              rows={6}
              required={post.type !== "POLL"}
              maxLength={5000}
              className="input resize-y leading-relaxed"
            />
          </div>

          {post.type === "EVENT" && (
            <div className="grid gap-3 rounded-xl bg-emerald-50/60 p-3 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor={`edit-at-${post.id}`}>Starts</label>
                <input id={`edit-at-${post.id}`} name="eventAt" type="datetime-local" required defaultValue={toLocalInput(post.eventAt)} className="input" />
              </div>
              <div>
                <label className="label" htmlFor={`edit-end-${post.id}`}>Ends <span className="font-normal text-slate-400">(optional)</span></label>
                <input id={`edit-end-${post.id}`} name="eventEndAt" type="datetime-local" defaultValue={toLocalInput(post.eventEndAt ?? null)} className="input" />
              </div>
              <div className="sm:col-span-2">
                <label className="label" htmlFor={`edit-loc-${post.id}`}>Location</label>
                <div className="relative">
                  <MapPin className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input id={`edit-loc-${post.id}`} name="eventLocation" defaultValue={post.eventLocation ?? ""} maxLength={120} className="input pl-9" />
                </div>
              </div>
            </div>
          )}

          {post.needsConsent && (
            <div className="space-y-2 rounded-xl bg-violet-50/60 p-3">
              <div>
                <label className="label" htmlFor={`edit-by-${post.id}`}>Reply by <span className="font-normal text-slate-400">(optional)</span></label>
                <div className="relative max-w-56">
                  <CalendarClock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input id={`edit-by-${post.id}`} name="respondBy" type="date" defaultValue={toLocalDate(post.respondBy)} className="input pl-9" />
                </div>
              </div>
              <p className="text-xs text-slate-600">
                Answers already given are kept. If you change what you&apos;re asking, post a new permission slip instead,
                so parents agree to the right thing. Answers lock at the end of the reply-by date{post.type === "EVENT" ? ", or when the event starts if that's sooner" : ""}.
              </p>
            </div>
          )}

          <div>
            <span className="label">Photo</span>
            {shownImage ? (
              <div className="relative overflow-hidden rounded-xl border border-slate-200">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={shownImage} alt="Post photo" className="max-h-56 w-full object-cover" />
                <button
                  type="button"
                  onClick={() => {
                    if (preview) {
                      setPreview(null);
                      if (fileRef.current) fileRef.current.value = "";
                    } else setRemoveImage(true);
                  }}
                  className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-full bg-slate-900/70 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-900"
                >
                  <X className="h-3.5 w-3.5" /> Remove
                </button>
              </div>
            ) : removeImage && post.image ? (
              <button
                type="button"
                onClick={() => setRemoveImage(false)}
                className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800"
              >
                <Undo2 className="h-4 w-4" /> Photo will be removed. Undo
              </button>
            ) : null}
            <label className="btn-ghost mt-2 cursor-pointer px-3 py-2 ring-1 ring-slate-200">
              <ImagePlus className="h-4 w-4" />
              {shownImage ? "Replace photo" : "Add a photo"}
              <input
                ref={fileRef}
                type="file"
                name="image"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  setPreview(f ? URL.createObjectURL(f) : null);
                }}
              />
            </label>
            {removeImage && <input type="hidden" name="removeImage" value="on" />}
          </div>

          {state.error && <p role="alert" className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">{state.error}</p>}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-5 py-4">
          <p className="text-xs text-slate-400">People won&apos;t be emailed again.</p>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} disabled={pending} className="btn-ghost">Cancel</button>
            <button type="submit" disabled={pending} className="btn-primary">
              {pending && <Loader2 className="h-4 w-4 animate-spin" />}
              Save changes
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
