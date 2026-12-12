"use client";

import { useSyncExternalStore } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { applyTheme, storedTheme, THEME_KEY, type ThemeChoice } from "@/lib/theme";

const OPTIONS: { value: ThemeChoice; label: string; icon: typeof Sun }[] = [
  { value: "system", label: "Device", icon: Monitor },
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
];

// The saved choice lives in localStorage; re-read it when it changes (here or in another tab).
const listeners = new Set<() => void>();
function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === THEME_KEY) {
      applyTheme(storedTheme());
      cb();
    }
  };
  addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    removeEventListener("storage", onStorage);
  };
}

/** Settings → Appearance. */
export function ThemePicker() {
  const choice = useSyncExternalStore(subscribe, storedTheme, () => "system" as ThemeChoice);
  return (
    <section className="card p-5" aria-labelledby="appearance-heading">
      <h2 id="appearance-heading" className="font-semibold text-slate-900">Appearance</h2>
      <p className="mt-1 text-sm text-slate-500">Dark mode is easier on the eyes at night. &ldquo;Device&rdquo; follows your phone or computer.</p>
      <div role="radiogroup" aria-label="Theme" className="mt-4 grid grid-cols-3 gap-2">
        {OPTIONS.map(({ value, label, icon: Icon }) => {
          const on = choice === value;
          return (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => {
                applyTheme(value);
                listeners.forEach((l) => l());
              }}
              className={`flex flex-col items-center gap-1.5 rounded-xl px-3 py-3 text-sm font-medium ring-1 transition ${
                on ? "bg-brand-50 text-brand-700 ring-brand-500" : "text-slate-600 ring-slate-200 hover:bg-slate-50"
              }`}
            >
              <Icon className="h-5 w-5" aria-hidden />
              {label}
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-xs text-slate-400">Saved on this device.</p>
    </section>
  );
}
