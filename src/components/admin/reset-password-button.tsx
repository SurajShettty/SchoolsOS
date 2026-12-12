"use client";

import { useActionState, useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Check, Copy, KeyRound, Loader2, Mail, RefreshCw, X } from "lucide-react";
import { sendPasswordLink, setTemporaryPassword, type FormState } from "@/lib/actions";

// No look-alikes (0/O, 1/l/I), so it can be read out over the phone.
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

/** A random password like "k7qm-pt4r-wd9x". */
function suggestPassword() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const chars = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
  return `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

type Person = { id: number; name: string; email: string; neverSignedIn: boolean };

/** Key button on the People list: email a reset link, or set a temporary password. */
export function ResetPasswordButton({ person }: { person: Person }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const close = useCallback(() => setOpen(false), []);
  useEffect(() => {
    if (wasOpen.current && !open) button.current?.focus();
    wasOpen.current = open;
  }, [open]);
  const label = `Reset password for ${person.name}`;
  return (
    <>
      <button
        ref={button}
        type="button"
        onClick={() => setOpen(true)}
        aria-label={label}
        title="Reset password"
        className="rounded-lg p-1.5 text-slate-400 transition hover:bg-brand-50 hover:text-brand-600"
      >
        <KeyRound className="h-4 w-4" />
      </button>
      {open && <ResetDialog person={person} onClose={close} />}
    </>
  );
}

function ResetDialog({ person, onClose }: { person: Person; onClose: () => void }) {
  const first = person.name.split(" ")[0];
  const [sending, startSend] = useTransition();
  const [linkState, setLinkState] = useState<FormState>({});
  const [tempState, setTemp, saving] = useActionState<FormState, FormData>(setTemporaryPassword.bind(null, person.id), {});
  const [password, setPassword] = useState(suggestPassword);
  const [savedPassword, setSavedPassword] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const busy = sending || saving;
  const panel = useRef<HTMLDivElement>(null);

  // Remember which password was saved, so it can be shown to copy even if the field changes.
  const submitted = useRef("");
  useEffect(() => {
    if (tempState.ok) setSavedPassword(submitted.current);
  }, [tempState.ok, tempState.at]);

  useEffect(() => {
    panel.current?.querySelector<HTMLElement>("button[data-autofocus]")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, busy]);

  const copy = async () => {
    if (!savedPassword) return;
    try {
      await navigator.clipboard.writeText(savedPassword);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard blocked: the password is on screen to copy by hand.
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/30 backdrop-blur-[2px] sm:items-center sm:p-4" onClick={() => !busy && onClose()}>
      <div
        ref={panel}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="reset-title"
        className="flex max-h-[92vh] w-full flex-col rounded-t-2xl bg-white text-left shadow-xl sm:max-w-lg sm:rounded-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 id="reset-title" className="font-semibold text-slate-900">Reset password for {person.name}</h2>
          <button type="button" onClick={onClose} disabled={busy} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* Option 1: email */}
          <section aria-labelledby="reset-email" className="rounded-xl border border-slate-200 p-4">
            <h3 id="reset-email" className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Mail className="h-4 w-4 text-brand-600" aria-hidden /> Email a link
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              {person.neverSignedIn
                ? <>{first} hasn&apos;t signed in yet, so they&apos;ll get their invite again: a link to choose a password.</>
                : <>{first} gets a link to choose a new password. It works for 24 hours, and their current password keeps working until they use it.</>}
            </p>
            <p className="mt-1 truncate text-xs text-slate-500">To {person.email}</p>
            {linkState.ok ? (
              <p role="status" className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700">
                <Check className="h-4 w-4" aria-hidden /> Link sent to {person.email}
              </p>
            ) : (
              <button
                type="button"
                data-autofocus
                disabled={busy}
                onClick={() => startSend(async () => setLinkState(await sendPasswordLink(person.id)))}
                className="btn-primary mt-3"
              >
                {sending && <Loader2 className="h-4 w-4 animate-spin" />}
                Send link
              </button>
            )}
            {linkState.error && <p role="alert" className="mt-3 rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">{linkState.error}</p>}
          </section>

          {/* Option 2: temporary password */}
          <section aria-labelledby="reset-temp" className="rounded-xl border border-slate-200 p-4">
            <h3 id="reset-temp" className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <KeyRound className="h-4 w-4 text-brand-600" aria-hidden /> Set a temporary password
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              For when {first} can&apos;t get to their email. Tell them the password yourself. They&apos;ll choose their own the next time
              they sign in, and they&apos;re signed out on every device now.
            </p>
            {savedPassword ? (
              <div role="status" className="mt-3 rounded-xl bg-emerald-50 p-3.5">
                <p className="text-sm font-medium text-emerald-800">Temporary password set. Give it to {first}:</p>
                <div className="mt-2 flex items-center gap-2">
                  <code className="min-w-0 flex-1 truncate rounded-lg bg-white px-3 py-2 font-mono text-base text-slate-900 ring-1 ring-emerald-200">
                    {savedPassword}
                  </code>
                  <button type="button" onClick={copy} className="btn-ghost shrink-0 py-2" aria-label="Copy the temporary password">
                    {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
                    {copied ? "Copied" : "Copy"}
                  </button>
                </div>
                <p className="mt-2 text-xs text-emerald-800">It won&apos;t be shown again once you close this.</p>
              </div>
            ) : (
              <form
                action={(fd) => {
                  submitted.current = String(fd.get("password") ?? "");
                  setTemp(fd);
                }}
                className="mt-3"
              >
                <label htmlFor="temp-password" className="label">Temporary password</label>
                <div className="flex gap-2">
                  <input
                    id="temp-password"
                    name="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="off"
                    spellCheck={false}
                    minLength={8}
                    required
                    className="input min-w-0 flex-1 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setPassword(suggestPassword())}
                    className="btn-ghost shrink-0 px-3"
                    aria-label="Suggest another password"
                    title="Suggest another"
                  >
                    <RefreshCw className="h-4 w-4" aria-hidden />
                  </button>
                </div>
                {tempState.error && <p role="alert" className="mt-3 rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">{tempState.error}</p>}
                <button type="submit" disabled={busy} className="btn-ghost mt-3 ring-1 ring-slate-200">
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                  Set temporary password
                </button>
              </form>
            )}
          </section>
        </div>

        <div className="flex justify-end border-t border-slate-100 px-5 py-4">
          <button type="button" onClick={onClose} disabled={busy} className="btn-ghost">
            {linkState.ok || savedPassword ? "Done" : "Cancel"}
          </button>
        </div>
      </div>
    </div>
  );
}
