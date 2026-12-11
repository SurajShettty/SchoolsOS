"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useOffline } from "next/offline";
import { Download, Share, SquarePlus, WifiOff, X, MoreVertical, CheckCircle2 } from "lucide-react";

type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
declare global {
  interface Window {
    __sosInstall?: InstallPromptEvent | null;
  }
}

/** installed: opened from the home screen. prompt: the browser can install it in one tap. ios: Share → Add to Home Screen. manual: use the browser menu. */
export type InstallMode = "unknown" | "installed" | "prompt" | "ios" | "manual";

function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
}
export function isIos() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}
function currentMode(): InstallMode {
  if (isStandalone()) return "installed";
  if (window.__sosInstall) return "prompt";
  if (isIos()) return "ios";
  return "manual";
}
function subscribe(cb: () => void) {
  const mq = window.matchMedia("(display-mode: standalone)");
  window.addEventListener("sos-install", cb);
  mq.addEventListener("change", cb);
  return () => {
    window.removeEventListener("sos-install", cb);
    mq.removeEventListener("change", cb);
  };
}

export function useInstall() {
  const mode = useSyncExternalStore(subscribe, currentMode, () => "unknown" as InstallMode);
  const install = async () => {
    const e = window.__sosInstall;
    if (!e) return false;
    await e.prompt();
    const { outcome } = await e.userChoice;
    window.__sosInstall = null; // each offer can only be used once
    window.dispatchEvent(new Event("sos-install"));
    return outcome === "accepted";
  };
  return { mode, install };
}

/** Registers the service worker that makes SchoolsOS installable and shows the offline page. */
export function ServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
  }, []);
  return null;
}

export function OfflineBanner() {
  const offline = useOffline();
  if (!offline) return null;
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 top-[max(0.75rem,env(safe-area-inset-top))] z-[60] flex justify-center px-4">
      <p className="flex items-center gap-2 rounded-full bg-slate-900 px-4 py-2 text-sm font-medium text-white shadow-lg">
        <WifiOff className="h-4 w-4" />
        You&apos;re offline. We&apos;ll catch up when you reconnect.
      </p>
    </div>
  );
}

function IosSteps() {
  return (
    <ol className="space-y-2 text-sm text-slate-600">
      <li className="flex items-start gap-2.5">
        <Step n={1} />
        <span>
          Tap <Share className="inline h-4 w-4 -translate-y-0.5 text-brand-600" aria-label="Share" /> <b>Share</b>. In Safari it may be under the <b>•••</b> button.
        </span>
      </li>
      <li className="flex items-start gap-2.5">
        <Step n={2} />
        <span>
          Choose <SquarePlus className="inline h-4 w-4 -translate-y-0.5 text-brand-600" aria-hidden /> <b>Add to Home Screen</b>, then <b>Add</b>.
        </span>
      </li>
      <li className="flex items-start gap-2.5">
        <Step n={3} />
        <span>Open SchoolsOS from your home screen and sign in once more.</span>
      </li>
    </ol>
  );
}

function ManualSteps() {
  return (
    <p className="text-sm text-slate-600">
      Open your browser&apos;s menu <MoreVertical className="inline h-4 w-4 -translate-y-0.5 text-brand-600" aria-label="menu" /> and choose{" "}
      <b>Install app</b> or <b>Add to Home screen</b>.
    </p>
  );
}

function Step({ n }: { n: number }) {
  return <span className="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700">{n}</span>;
}

const DISMISS_KEY = "sos-install-dismissed";
const DISMISS_DAYS = 30;

/** Phones only: a nudge at the top of the feed to add SchoolsOS to the home screen. */
export function InstallBanner() {
  const { mode, install } = useInstall();
  const [hidden, setHidden] = useState(true);
  const [showSteps, setShowSteps] = useState(false);

  useEffect(() => {
    const at = Number(localStorage.getItem(DISMISS_KEY) || 0);
    const phone = window.matchMedia("(pointer: coarse) and (max-width: 1023px)").matches;
    // Reading browser-only state after the first render keeps server and client HTML the same.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHidden(!phone || Date.now() - at < DISMISS_DAYS * 86400_000);
  }, []);

  if (hidden || mode === "unknown" || mode === "installed") return null;
  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, String(Date.now()));
    setHidden(true);
  };

  return (
    <section aria-label="Install the app" className="card p-4 lg:hidden">
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icons/icon-192.png" alt="" className="h-10 w-10 shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900">Install SchoolsOS</p>
          <p className="text-xs text-slate-500">Open it from your home screen in one tap.</p>
        </div>
        <button type="button" onClick={dismiss} aria-label="Not now" className="-mt-1 -mr-1 shrink-0 self-start rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
          <X className="h-4 w-4" />
        </button>
      </div>
      {mode === "prompt" ? (
        <button type="button" onClick={install} className="btn-primary mt-3 w-full py-2">
          <Download className="h-4 w-4" /> Install
        </button>
      ) : showSteps ? (
        <div className="mt-4 border-t border-slate-100 pt-4">{mode === "ios" ? <IosSteps /> : <ManualSteps />}</div>
      ) : (
        <button type="button" onClick={() => setShowSteps(true)} aria-expanded={false} className="btn-primary mt-3 w-full py-2">
          Show me how
        </button>
      )}
    </section>
  );
}

/** Settings: always-available instructions (the banner can be dismissed). Phones and tablets only. */
export function InstallCard() {
  const { mode, install } = useInstall();
  const [touch, setTouch] = useState(false);
  useEffect(() => {
    // Reading browser-only state after the first render keeps server and client HTML the same.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTouch(window.matchMedia("(pointer: coarse)").matches);
  }, []);
  if (mode === "unknown" || (!touch && mode !== "installed")) return null;
  return (
    <section className="card p-5" aria-labelledby="install-app">
      <div className="flex items-center gap-2">
        <Download className="h-4 w-4 text-brand-600" />
        <h2 id="install-app" className="text-sm font-semibold text-slate-900">Install the app</h2>
      </div>
      {mode === "installed" ? (
        <p className="mt-2 flex items-center gap-1.5 text-sm text-emerald-600">
          <CheckCircle2 className="h-4 w-4" /> You&apos;re using the installed app.
        </p>
      ) : (
        <>
          <p className="mt-1 mb-4 text-sm text-slate-500">
            Add SchoolsOS to your phone&apos;s home screen. It opens full screen, like any other app.
          </p>
          {mode === "prompt" ? (
            <button type="button" onClick={install} className="btn-primary">
              <Download className="h-4 w-4" /> Install SchoolsOS
            </button>
          ) : mode === "ios" ? (
            <IosSteps />
          ) : (
            <ManualSteps />
          )}
        </>
      )}
    </section>
  );
}
