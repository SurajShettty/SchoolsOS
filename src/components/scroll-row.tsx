"use client";

import { useEffect, useRef, useState } from "react";

/**
 * A row that scrolls sideways on small screens. It fades the edge that has more to see,
 * and brings the selected item (aria-current) into view, so nothing is silently cut off.
 */
export function ScrollRow({ className = "", children }: { className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () =>
      setEdges({ left: el.scrollLeft > 2, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 2 });
    // Centre the selected item by scrolling the row only (scrollIntoView could move the whole page).
    const current = el.querySelector<HTMLElement>("[aria-current]");
    if (current) el.scrollLeft = current.offsetLeft - (el.clientWidth - current.offsetWidth) / 2;
    update();
    el.addEventListener("scroll", update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", update);
      ro.disconnect();
    };
  }, []);

  const fade = 28;
  const mask =
    edges.left || edges.right
      ? `linear-gradient(to right, ${edges.left ? "transparent" : "black"}, black ${edges.left ? fade : 0}px, black calc(100% - ${edges.right ? fade : 0}px), ${edges.right ? "transparent" : "black"})`
      : undefined;

  return (
    <div ref={ref} className={`no-scrollbar relative overflow-x-auto ${className}`} style={mask ? { maskImage: mask, WebkitMaskImage: mask } : undefined}>
      {children}
    </div>
  );
}
