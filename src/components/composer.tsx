"use client";

import { useActionState, useRef, useState } from "react";
import { ImagePlus, Loader2, MapPin, Pin, X } from "lucide-react";
import { createPost, type FormState } from "@/lib/actions";
import type { ClassRow, PostType } from "@/lib/queries";
import { TYPE_META } from "./badges";
import { Avatar } from "./avatar";
import { keepValues } from "@/lib/keep-values";

const TYPES: PostType[] = ["UPDATE", "ANNOUNCEMENT", "EVENT"];

export function Composer({
  userName,
  isAdmin,
  classes,
}: {
  userName: string;
  isAdmin: boolean;
  classes: ClassRow[];
}) {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<PostType>("UPDATE");
  const [preview, setPreview] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [state, action, pending] = useActionState<FormState, FormData>(async (prev, fd) => {
    const result = await createPost(prev, fd);
    if (result.ok) {
      // Start fresh after a successful post.
      setPreview(null);
      setType("UPDATE");
      setOpen(false);
    }
    return result;
  }, {});

  const clearImage = () => {
    if (fileRef.current) fileRef.current.value = "";
    setPreview(null);
  };

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="card flex w-full items-center gap-3 p-4 text-left transition hover:border-slate-300"
      >
        <Avatar name={userName} />
        <span className="flex-1 rounded-xl bg-slate-50 px-4 py-2.5 text-sm text-slate-400">
          Share an update with your school…
        </span>
      </button>
    );
  }

  return (
    <form ref={formRef} onSubmit={keepValues(action)} className="card p-4 sm:p-5">
      <div className="flex items-center justify-between">
        <div className="flex gap-1.5">
          {TYPES.map((t) => {
            const { label, icon: Icon } = TYPE_META[t];
            const active = t === type;
            return (
              <button
                key={t}
                type="button"
                onClick={() => setType(t)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                  active ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            );
          })}
        </div>
        <button type="button" onClick={() => setOpen(false)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Close">
          <X className="h-4 w-4" />
        </button>
      </div>
      <input type="hidden" name="type" value={type} />

      <div className="mt-4 space-y-3">
        {type !== "UPDATE" && (
          <input
            name="title"
            className="w-full border-0 bg-transparent p-0 text-lg font-semibold text-slate-900 placeholder:text-slate-300 focus:ring-0 focus:outline-none"
            placeholder={type === "EVENT" ? "Event name" : "Headline"}
            required={type === "EVENT"}
            maxLength={120}
          />
        )}
        <textarea
          name="body"
          rows={4}
          autoFocus
          required
          maxLength={5000}
          className="w-full resize-none border-0 bg-transparent p-0 text-[15px] leading-relaxed text-slate-800 placeholder:text-slate-400 focus:ring-0 focus:outline-none"
          placeholder={
            type === "EVENT"
              ? "What should families know about this event?"
              : type === "ANNOUNCEMENT"
                ? "Write your announcement…"
                : "What's happening at school today?"
          }
        />

        {type === "EVENT" && (
          <div className="grid gap-3 rounded-xl bg-emerald-50/60 p-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="eventAt">Date & time</label>
              <input id="eventAt" name="eventAt" type="datetime-local" required className="input" />
            </div>
            <div>
              <label className="label" htmlFor="eventLocation">Location</label>
              <div className="relative">
                <MapPin className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input id="eventLocation" name="eventLocation" className="input pl-9" placeholder="e.g. School auditorium" maxLength={120} />
              </div>
            </div>
          </div>
        )}

        {preview && (
          <div className="relative overflow-hidden rounded-xl border border-slate-200">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={preview} alt="Selected image preview" className="max-h-72 w-full object-cover" />
            <button
              type="button"
              onClick={clearImage}
              className="absolute top-2 right-2 rounded-full bg-slate-900/70 p-1.5 text-white hover:bg-slate-900"
              aria-label="Remove image"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {state.error && <p role="alert" className="mt-3 rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">{state.error}</p>}

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
        <label className="btn-ghost cursor-pointer px-3 py-2" title="Add a photo">
          <ImagePlus className="h-4 w-4" />
          <span className="hidden sm:inline">Photo</span>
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

        {isAdmin && (
          <label className="btn-ghost cursor-pointer px-3 py-2" title="Pin to top of feed">
            <input type="checkbox" name="pinned" className="peer sr-only" />
            <Pin className="h-4 w-4 peer-checked:text-brand-600" />
            <span className="hidden peer-checked:text-brand-700 sm:inline">Pin</span>
          </label>
        )}

        <div className="ml-auto flex items-center gap-2">
          <select name="audience" className="input w-auto py-2 pr-8" aria-label="Who can see this post" defaultValue="school">
            <option value="school">Whole school</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <button type="submit" disabled={pending} className="btn-primary py-2">
            {pending && <Loader2 className="h-4 w-4 animate-spin" />}
            Post
          </button>
        </div>
      </div>
    </form>
  );
}
