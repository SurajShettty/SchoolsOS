"use client";

import { useEffect } from "react";
import { markRead } from "@/lib/actions";

const VISIBLE_MS = 1000; // a post counts as seen after ~1s mostly on screen

/** Records which posts ([data-post-id]) the user has actually scrolled to and looked at. */
export function ReadTracker() {
  useEffect(() => {
    const sent = new Set<number>();
    const queue = new Set<number>();
    const timers = new Map<number, number>();

    const flush = () => {
      if (!queue.size) return;
      const ids = [...queue];
      queue.clear();
      markRead(ids).catch(() => ids.forEach((id) => sent.delete(id)));
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const id = Number((e.target as HTMLElement).dataset.postId);
          if (!id || sent.has(id)) continue;
          // Tall posts never get 60% of themselves on a phone screen, so "fills half the screen" also counts.
          const screen = e.rootBounds?.height ?? window.innerHeight;
          const seen = e.intersectionRatio >= 0.6 || e.intersectionRect.height >= screen * 0.5;
          if (seen) {
            if (timers.has(id)) continue;
            timers.set(
              id,
              window.setTimeout(() => {
                sent.add(id);
                queue.add(id);
              }, VISIBLE_MS),
            );
          } else {
            clearTimeout(timers.get(id));
            timers.delete(id);
          }
        }
      },
      { threshold: [0, 0.25, 0.5, 0.6, 0.75, 1] },
    );

    const observeAll = () => document.querySelectorAll<HTMLElement>("[data-post-id]").forEach((el) => observer.observe(el));
    observeAll();
    const mo = new MutationObserver(observeAll);
    mo.observe(document.body, { childList: true, subtree: true });

    const interval = window.setInterval(flush, 2000);
    const onHide = () => document.visibilityState === "hidden" && flush();
    document.addEventListener("visibilitychange", onHide);

    return () => {
      flush();
      observer.disconnect();
      mo.disconnect();
      clearInterval(interval);
      timers.forEach((t) => clearTimeout(t));
      document.removeEventListener("visibilitychange", onHide);
    };
  }, []);

  return null;
}
