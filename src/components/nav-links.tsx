"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, CalendarDays, Users, School, Settings, MessageCircle, UserRoundX } from "lucide-react";
import { UnreadBadge } from "./unread-messages";

const ICONS = { home: Home, events: CalendarDays, people: Users, classes: School, settings: Settings, messages: MessageCircle, absences: UserRoundX };
/** `count`: a number to show on the item (e.g. today's unseen absences); hidden when 0. */
export type NavItem = { href: string; label: string; icon: keyof typeof ICONS; unreadBadge?: boolean; count?: number; countLabel?: string };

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

export function BottomNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
      <div className="mx-auto flex max-w-md justify-around">
        {items.map((item) => {
          const Icon = ICONS[item.icon];
          const active = isActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-1 flex-col items-center gap-1 py-2.5 text-[11px] font-medium ${
                active ? "text-brand-700" : "text-slate-500"
              }`}
            >
              <span className="relative">
                <Icon className="h-5 w-5" strokeWidth={active ? 2.25 : 1.75} />
                {item.unreadBadge && <UnreadBadge className="absolute -top-1.5 left-3 h-4 min-w-4 px-1 text-[10px]" />}
                <CountBadge n={item.count} label={item.countLabel} className="absolute -top-1.5 left-3 h-4 min-w-4 px-1 text-[10px]" />
              </span>
              {item.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
