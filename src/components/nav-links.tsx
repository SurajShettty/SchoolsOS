"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Activity, Backpack, CalendarClock, Home, CalendarDays, LayoutDashboard, Menu, Users, School, Settings, MessageCircle, UserRoundX, X } from "lucide-react";
import { UnreadBadge } from "./unread-messages";

const ICONS = { home: Home, events: CalendarDays, people: Users, classes: School, settings: Settings, messages: MessageCircle, absences: UserRoundX, engagement: Activity, dashboard: LayoutDashboard, students: Backpack, timetable: CalendarClock };
/** `count`: a number to show on the item (e.g. today's unseen absences); hidden when 0. */
/** `phone: "more"`: on phones, listed under the More tab instead of taking a tab of its own. */
export type NavItem = {
  href: string; label: string; icon: keyof typeof ICONS;
  unreadBadge?: boolean; count?: number; countLabel?: string; phone?: "more";
};

function CountBadge({ n, label, className }: { n?: number; label?: string; className: string }) {
  if (!n) return null;
  return (
    <span className={`inline-flex items-center justify-center rounded-full bg-rose-600 font-semibold text-white ${className}`} aria-label={label}>
      {n > 9 ? "9+" : n}
    </span>
  );
}

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

export function SideNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <nav className="space-y-1">
      {items.map((item) => {
        const Icon = ICONS[item.icon];
        const active = isActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
              active ? "bg-brand-50 text-brand-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <Icon className="h-[18px] w-[18px]" strokeWidth={active ? 2.25 : 1.75} />
            {item.label}
            {item.unreadBadge && <UnreadBadge className="ml-auto" />}
            <CountBadge n={item.count} label={item.countLabel} className="ml-auto h-5 min-w-5 px-1.5 text-[11px]" />
          </Link>
        );
      })}
    </nav>
  );
}

/**
 * Phone tab bar: up to five tabs. Items marked `phone: "more"` live behind a More tab, which opens a
 * short menu above the bar (closes on choosing, tapping outside, or Escape).
 */
export function BottomNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const bar = items.filter((item) => item.phone !== "more");
  const more = items.filter((item) => item.phone === "more");
  // The page the menu was opened on: moving to another page closes it by itself. (Closing it from a
  // link's own click would unmount the link mid-navigation, and the navigation would be dropped.)
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  const setOpen = (v: boolean | ((o: boolean) => boolean)) =>
    setOpenOn((cur) => ((typeof v === "function" ? v(cur === pathname) : v) ? pathname : null));
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const moreActive = more.some((item) => isActive(pathname, item.href));
  const moreCount = more.reduce((n, item) => n + (item.count ?? 0), 0);

  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLElement>("a")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenOn(null);
        button.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const tab = (active: boolean) =>
    `flex min-w-0 flex-1 flex-col items-center gap-1 py-2.5 text-[11px] font-medium ${active ? "text-brand-700" : "text-slate-500"}`;

  return (
    <>
      {open && <div className="fixed inset-0 z-20 bg-slate-900/20 lg:hidden" onClick={() => setOpen(false)} aria-hidden />}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        {open && (
          <div
            ref={menu}
            id="more-menu"
            role="dialog"
            aria-label="More"
            className="absolute inset-x-0 bottom-full mx-auto max-w-md rounded-t-2xl border-t border-slate-200 bg-white p-2 shadow-[0_-8px_24px_-12px_rgba(15,23,42,0.25)]"
          >
            <ul className="grid grid-cols-1 gap-0.5">
              {more.map((item) => {
                const Icon = ICONS[item.icon];
                const active = isActive(pathname, item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={() => active && setOpen(false)}
                      aria-current={active ? "page" : undefined}
                      className={`flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium ${
                        active ? "bg-brand-50 text-brand-700" : "text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <Icon className="h-5 w-5" strokeWidth={active ? 2.25 : 1.75} />
                      {item.label}
                      <CountBadge n={item.count} label={item.countLabel} className="ml-auto h-5 min-w-5 px-1.5 text-[11px]" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        <div className="mx-auto flex max-w-md justify-around">
          {bar.map((item) => {
            const Icon = ICONS[item.icon];
            const active = isActive(pathname, item.href);
            return (
              <Link key={item.href} href={item.href} onClick={() => active && setOpen(false)} className={tab(active)}>
                <span className="relative">
                  <Icon className="h-5 w-5" strokeWidth={active ? 2.25 : 1.75} />
                  {item.unreadBadge && <UnreadBadge className="absolute -top-1.5 left-3 h-4 min-w-4 px-1 text-[10px]" />}
                  <CountBadge n={item.count} label={item.countLabel} className="absolute -top-1.5 left-3 h-4 min-w-4 px-1 text-[10px]" />
                </span>
                <span className="max-w-full truncate">{item.label}</span>
              </Link>
            );
          })}
          {more.length > 0 && (
            <button
              ref={button}
              type="button"
              onClick={() => setOpen((o) => !o)}
              aria-expanded={open}
              aria-controls="more-menu"
              className={tab(moreActive || open)}
            >
              <span className="relative">
                {open ? <X className="h-5 w-5" strokeWidth={2.25} /> : <Menu className="h-5 w-5" strokeWidth={moreActive ? 2.25 : 1.75} />}
                {moreCount > 0 && !open && (
                  <span className="absolute -top-0.5 -right-1 h-2.5 w-2.5 rounded-full bg-rose-600 ring-2 ring-white" aria-hidden />
                )}
              </span>
              <span>More{moreCount > 0 && <span className="sr-only"> ({moreCount} new)</span>}</span>
            </button>
          )}
        </div>
      </nav>
    </>
  );
}
