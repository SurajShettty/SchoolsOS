"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

/**
 * Two panes on desktop (list + thread). On phones, the list at /messages and the thread at /messages/[id].
 * Also refreshes the list every 15s so new conversations and previews show up.
 */
export function MessagesShell({ list, children }: { list: React.ReactNode; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const inThread = pathname !== "/messages";

  useEffect(() => {
    const id = window.setInterval(() => document.visibilityState === "visible" && router.refresh(), 15_000);
    return () => clearInterval(id);
  }, [router]);

  return (
    <div className="mx-auto flex h-[calc(100dvh-57px-65px)] max-w-6xl lg:h-screen lg:p-6">
      <div className="card flex min-w-0 flex-1 overflow-hidden max-lg:rounded-none max-lg:border-0">
        <aside className={`w-full shrink-0 border-r border-slate-100 lg:flex lg:w-80 ${inThread ? "hidden" : "flex"} flex-col`}>
          {list}
        </aside>
        <section className={`min-w-0 flex-1 ${inThread ? "flex" : "hidden lg:flex"} flex-col`}>{children}</section>
      </div>
    </div>
  );
}
