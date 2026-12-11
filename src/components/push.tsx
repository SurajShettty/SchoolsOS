"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell, BellRing, CheckCircle2, Loader2, X } from "lucide-react";
import { disablePush, enablePush, syncPush, testPush } from "@/lib/push-actions";
import { isIos } from "./pwa";

/**
 * loading: still checking. unavailable: the server has no push keys. unsupported: this browser can't.
 * ios-install: iPhone/iPad Safari, which only allows notifications from the home-screen app.
 * denied: blocked in the browser. off / on: this device does or doesn't get notifications.
 */
type PushState = "loading" | "unavailable" | "unsupported" | "ios-install" | "denied" | "off" | "on";

/** Remembers, per person, that they turned notifications on here (to pick them up again after a new subscription). */
const flag = (userId: number) => `sos-push-on:${userId}`;
const PROMPT_DISMISS_KEY = "sos-push-dismissed";
const PROMPT_DISMISS_DAYS = 30;

function standalone() {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const b64 = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

const json = (s: PushSubscription) => s.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };

function usePush(publicKey: string | null, userId: number) {
  const [state, setState] = useState<PushState>("loading");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    const set = (s: PushState) => live && setState(s);
    (async () => {
      if (!publicKey) return set("unavailable");
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        return set(isIos() && !standalone() ? "ios-install" : "unsupported");
      }
      if (Notification.permission === "denied") return set("denied");
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (!sub || Notification.permission !== "granted") return set("off");
      let on = await syncPush(json(sub));
      // The browser renewed its subscription, or the server lost it: this person turned it on here, so keep it on.
      if (!on && localStorage.getItem(flag(userId))) on = !!(await enablePush(json(sub))).ok;
      set(on ? "on" : "off");
    })().catch(() => set("unsupported"));
    return () => {
      live = false;
    };
  }, [publicKey, userId]);

  const enable = useCallback(async () => {
    if (!publicKey) return;
    setBusy(true);
    setError(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "denied" : "off");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      const key = keyBytes(publicKey);
      const sameKey = (s: PushSubscription) => {
        const k = s.options.applicationServerKey;
        return !k || new Uint8Array(k).every((b, i) => b === key[i]);
      };
      if (sub && !sameKey(sub)) {
        await sub.unsubscribe(); // made with an older server key
        sub = null;
      }
      sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      const res = await enablePush(json(sub));
      if (res.error) {
        setError(res.error);
        return;
      }
      localStorage.setItem(flag(userId), "1");
      setState("on");
    } catch {
      setError("Notifications couldn't be turned on in this browser. Please try again.");
    } finally {
      setBusy(false);
    }
  }, [publicKey, userId]);

  const disable = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await disablePush(sub.endpoint);
        await sub.unsubscribe();
      }
      localStorage.removeItem(flag(userId));
      setState("off");
    } catch {
      setError("Notifications couldn't be turned off. Please try again.");
    } finally {
      setBusy(false);
    }
  }, [userId]);

  return { state, busy, error, setError, enable, disable };
}

/** Settings: turn notifications on or off for this device, and send a test. */
export function PushCard({ publicKey, userId }: { publicKey: string | null; userId: number }) {
  const { state, busy, error, setError, enable, disable } = usePush(publicKey, userId);
  const [testing, setTesting] = useState<"idle" | "sending" | "sent">("idle");
  if (state === "loading" || state === "unavailable") return null;

  const test = async () => {
    setTesting("sending");
    setError(null);
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    const res = sub ? await testPush(sub.endpoint) : { error: "Notifications are off on this device." };
    if (res.error) setError(res.error);
    setTesting(res.error ? "idle" : "sent");
  };

  return (
    <section className="card p-5" aria-labelledby="push-heading">
      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <BellRing className="h-4 w-4 text-brand-600" />
            <h2 id="push-heading" className="text-sm font-semibold text-slate-900">Notifications on this device</h2>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {state === "on"
              ? "This device shows a notification for new posts and messages, as chosen below."
              : state === "off"
                ? "Get a notification here for new posts and messages, even when SchoolsOS is closed."
                : state === "denied"
                  ? "Notifications are blocked for SchoolsOS in this browser. Allow them in the browser’s site settings, then come back here."
                  : state === "ios-install"
                    ? "On iPhone and iPad, notifications work in the installed app. Add SchoolsOS to your Home Screen (see above), open it from there, and turn them on in its Settings."
                    : "This browser can’t show notifications. Emails still reach you."}
          </p>
        </div>
        {(state === "on" || state === "off") && (
          <button
            type="button"
            role="switch"
            aria-checked={state === "on"}
            aria-labelledby="push-heading"
            disabled={busy}
            onClick={state === "on" ? disable : enable}
            className={`relative mt-0.5 inline-flex h-7 w-12 shrink-0 items-center rounded-full transition disabled:opacity-60 ${
              state === "on" ? "bg-brand-600" : "bg-slate-300"
            }`}
          >
            <span
              className={`flex h-6 w-6 items-center justify-center rounded-full bg-white shadow transition ${
                state === "on" ? "translate-x-[22px]" : "translate-x-0.5"
              }`}
            >
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" />}
            </span>
          </button>
        )}
      </div>
      {state === "on" && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button type="button" onClick={test} disabled={testing === "sending"} className="btn bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50">
            {testing === "sending" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Bell className="h-4 w-4" />}
            Send a test
          </button>
          {testing === "sent" && (
            <p className="flex items-center gap-1.5 text-sm text-emerald-600" role="status">
              <CheckCircle2 className="h-4 w-4" /> Sent. It should appear in a moment.
            </p>
          )}
        </div>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-rose-600">{error}</p>}
    </section>
  );
}

/**
 * Feed: a one-time offer to turn notifications on. Shown in the installed app, and on
 * computers; in a phone browser the install banner comes first.
 */
export function PushPrompt({ publicKey, userId }: { publicKey: string | null; userId: number }) {
  const { state, busy, error, enable } = usePush(publicKey, userId);
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    const at = Number(localStorage.getItem(PROMPT_DISMISS_KEY) || 0);
    const phoneBrowser = window.matchMedia("(pointer: coarse) and (max-width: 1023px)").matches && !standalone();
    const undecided = "Notification" in window && Notification.permission === "default";
    // Reading browser-only state after the first render keeps server and client HTML the same.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHidden(phoneBrowser || !undecided || Date.now() - at < PROMPT_DISMISS_DAYS * 86400_000);
  }, []);

  if (hidden || state !== "off") return null;
  const dismiss = () => {
    localStorage.setItem(PROMPT_DISMISS_KEY, String(Date.now()));
    setHidden(true);
  };

  return (
    <section aria-label="Turn on notifications" className="card p-4">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
          <Bell className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900">Don&apos;t miss what matters</p>
          <p className="text-xs text-slate-500">Get notified about announcements, permission requests and messages.</p>
        </div>
        <button type="button" onClick={dismiss} aria-label="Not now" className="-mt-1 -mr-1 shrink-0 self-start rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
          <X className="h-4 w-4" />
        </button>
      </div>
      <button type="button" onClick={enable} disabled={busy} className="btn-primary mt-3 w-full py-2 sm:w-auto">
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <BellRing className="h-4 w-4" />}
        Turn on notifications
      </button>
      {error && <p role="alert" className="mt-2 text-sm text-rose-600">{error}</p>}
    </section>
  );
}

/** Keeps this device linked to the signed-in person (after signing back in); renders nothing. */
export function PushSync({ publicKey, userId }: { publicKey: string | null; userId: number }) {
  usePush(publicKey, userId);
  return null;
}
