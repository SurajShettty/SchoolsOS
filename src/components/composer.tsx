"use client";

import { useActionState, useRef, useState } from "react";
import { CalendarClock, ClipboardCheck, Clock, ImagePlus, Loader2, MapPin, Pin, X } from "lucide-react";
import { createPost, type FormState } from "@/lib/actions";
import type { ClassRow, PostType } from "@/lib/queries";
import { TYPE_META } from "./badges";
import { Avatar } from "./avatar";
import { keepValues } from "@/lib/keep-values";
import { TimeZoneInput } from "./time-zone-input";

const TYPES: PostType[] = ["UPDATE", "ANNOUNCEMENT", "EVENT", "PERMISSION"];

/** "YYYY-MM-DDTHH:mm" for a local date, as <input type="datetime-local"> wants. */
function localInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** One-tap publish times: the next 8 am, and Monday 8 am when that's a different day. */
function quickTimes() {
  const now = new Date();
  const next8 = new Date(now);
  next8.setHours(8, 0, 0, 0);
  if (next8 <= now) next8.setDate(next8.getDate() + 1);
  const label = next8.getDate() === now.getDate() ? "Today, 8 am" : "Tomorrow, 8 am";
  const times = [{ label, value: localInput(next8) }];
  const monday = new Date(next8);
  monday.setDate(monday.getDate() + ((8 - monday.getDay()) % 7 || 7));
  if (next8.getDay() !== 1) times.push({ label: "Monday, 8 am", value: localInput(monday) });
  return times;
}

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
  const [scheduling, setScheduling] = useState(false);
  const [askConsent, setAskConsent] = useState(false);
  const [publishAt, setPublishAt] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [state, action, pending] = useActionState<FormState, FormData>(async (prev, fd) => {
    const result = await createPost(prev, fd);
    if (result.ok) {
      // Start fresh after a successful post.
      setPreview(null);
      setType("UPDATE");
      setScheduling(false);
      setAskConsent(false);
      setPublishAt("");
      setOpen(false);
    }
    return result;
  }, {});

  // Closing the composer dismisses its last error, so it doesn't greet you when you reopen it.
  const [dismissed, setDismissed] = useState<FormState | null>(null);
  const error = state !== dismissed ? state.error : undefined;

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
      <div className="flex items-start justify-between gap-2">
        {/* Phones: a 2 x 2 grid, so every post type is visible without scrolling. */}
        <div className="grid flex-1 grid-cols-2 gap-1.5 sm:flex sm:flex-none" role="group" aria-label="Type of post">
          {TYPES.map((t) => {
            const { label, icon: Icon } = TYPE_META[t];
            const active = t === type;
            return (
              <button
                key={t}
                type="button"
                onClick={() => setType(t)}
                aria-pressed={active}
                className={`inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-2 text-xs font-medium transition sm:py-1.5 ${
                  active ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            setScheduling(false);
            setPublishAt("");
            setDismissed(state);
          }}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
          aria-label="Close"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <input type="hidden" name="type" value={type} />
      <TimeZoneInput />

      <div className="mt-4 space-y-3">
        {type !== "UPDATE" && (
          <input
            name="title"
            className="w-full border-0 bg-transparent p-0 text-lg font-semibold text-slate-900 placeholder:text-slate-300 focus:ring-0 focus:outline-none"
            placeholder={type === "EVENT" ? "Event name" : type === "PERMISSION" ? "What needs permission?" : "Headline"}
            required={type === "EVENT" || type === "PERMISSION"}
            maxLength={120}
          />
        )}
        <textarea
          name="body"
          rows={4}
          autoFocus
          required
          maxLength={5000}
          className="w-full resize-none border-0 bg-transparent p-0 text-base leading-relaxed text-slate-800 placeholder:text-slate-400 focus:ring-0 sm:text-[15px] focus:outline-none"
          placeholder={
            type === "EVENT"
              ? "What should families know about this event?"
              : type === "PERMISSION"
                ? "Give the details parents need to decide, e.g. where, when, cost, what to bring."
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
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg bg-white/70 p-2.5 ring-1 ring-emerald-100 sm:col-span-2">
              <input
                type="checkbox"
                name="askConsent"
                checked={askConsent}
                onChange={(e) => setAskConsent(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-brand-600"
              />
              <span>
                <span className="flex items-center gap-1.5 text-sm font-medium text-slate-800">
                  <ClipboardCheck className="h-4 w-4 text-violet-600" /> Ask parents for permission
                </span>
                <span className="block text-xs text-slate-500">For trips and outings: each child&apos;s parents answer yes or no.</span>
              </span>
            </label>
          </div>
        )}

        {(type === "PERMISSION" || (type === "EVENT" && askConsent)) && (
          <div className="rounded-xl bg-violet-50/60 p-3">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="label" htmlFor="respondBy">Reply by <span className="font-normal text-slate-400">(optional)</span></label>
                <div className="relative">
                  <CalendarClock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input id="respondBy" name="respondBy" type="date" className="input pl-9" />
                </div>
              </div>
              <p className="flex-1 pb-2 text-xs text-slate-500">
                {type === "EVENT"
                  ? "Parents answer yes or no for each of their children. With no date, answers close when the event starts."
                  : "Parents answer yes or no for each of their children. Answers lock after the reply-by date."}
              </p>
            </div>
          </div>
        )}

        {scheduling && (
          <div className="flex flex-wrap items-end gap-3 rounded-xl bg-brand-50/60 p-3">
            <div>
              <label className="label" htmlFor="publishAt">Publish at</label>
              <input
                id="publishAt"
                name="publishAt"
                type="datetime-local"
                required
                value={publishAt}
                onChange={(e) => setPublishAt(e.target.value)}
                className="input"
              />
            </div>
            <div className="flex flex-wrap gap-1.5 pb-1.5">
              {quickTimes().map((q) => (
                <button
                  key={q.label}
                  type="button"
                  onClick={() => setPublishAt(q.value)}
                  className={`rounded-full px-3 py-1.5 text-xs font-medium ring-1 transition ring-inset ${
                    publishAt === q.value ? "bg-brand-600 text-white ring-brand-600" : "bg-white text-slate-700 ring-slate-200 hover:ring-slate-300"
                  }`}
                >
                  {q.label}
                </button>
              ))}
            </div>
            <p className="w-full text-xs text-slate-500">Hidden until then. Families get it, and its emails, at that time.</p>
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

      {error && <p role="alert" className="mt-3 rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">{error}</p>}

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
        {/* Phones: who sees it on its own row, then the tools and Post. */}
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

        <button
          type="button"
          onClick={() => {
            setScheduling((s) => !s);
            if (!publishAt) setPublishAt(quickTimes()[0]!.value);
          }}
          title={scheduling ? "Post now instead" : "Schedule for later"}
          aria-label={scheduling ? "Don't schedule" : "Schedule"}
          className="btn-ghost px-3 py-2"
        >
          {scheduling ? <X className="h-4 w-4" /> : <Clock className="h-4 w-4" />}
          <span className="hidden sm:inline">{scheduling ? "Don't schedule" : "Schedule"}</span>
        </button>
        <select name="audience" className="input order-first w-full py-2 pr-8 sm:order-none sm:ml-auto sm:w-auto" aria-label="Who can see this post" defaultValue="school">
          <option value="school">Whole school</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <button type="submit" disabled={pending} className="btn-primary ml-auto px-6 py-2.5 sm:ml-0 sm:px-4 sm:py-2">
          {pending && <Loader2 className="h-4 w-4 animate-spin" />}
          {scheduling ? "Schedule" : "Post"}
        </button>
      </div>
    </form>
  );
}
