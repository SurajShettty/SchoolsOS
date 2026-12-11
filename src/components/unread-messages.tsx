"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { getUnreadMessageCount } from "@/lib/message-actions";

const Ctx = createContext<{ count: number; refresh: () => void }>({ count: 0, refresh: () => {} });

/** Shares one unread-messages count between the sidebar and the bottom bar. */
export function UnreadMessagesProvider({ initial, enabled, children }: { initial: number; enabled: boolean; children: React.ReactNode }) {
  const [count, setCount] = useState(initial);
  const pathname = usePathname();

  const refresh = useCallback(() => {
    if (enabled) getUnreadMessageCount().then(setCount).catch(() => {});
  }, [enabled]);

  // On every navigation (e.g. after reading a thread), and every 30 seconds while the tab is visible.
  useEffect(() => {
    refresh();
  }, [pathname, refresh]);
  useEffect(() => {
    if (!enabled) return;
    const id = window.setInterval(() => document.visibilityState === "visible" && refresh(), 30_000);
    return () => clearInterval(id);
  }, [enabled, refresh]);

  return <Ctx.Provider value={{ count, refresh }}>{children}</Ctx.Provider>;
}

export const useUnreadMessages = () => useContext(Ctx);

export function UnreadBadge({ className = "" }: { className?: string }) {
  const { count } = useUnreadMessages();
  if (!count) return null;
  return (
    <span
      className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1.5 text-[11px] font-semibold text-white ${className}`}
      aria-label={`${count} unread`}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}
