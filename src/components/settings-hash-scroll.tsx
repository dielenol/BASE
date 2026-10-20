"use client";

import { useEffect } from "react";

/** Restore a fragment jump missed while the server-rendered settings page was streaming. */
export function SettingsHashScroll() {
  useEffect(() => {
    const hash = window.location.hash;
    if (!hash) return;
    const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    if (navigation?.type === "back_forward") return;

    let id: string;
    try {
      id = decodeURIComponent(hash.slice(1));
    } catch {
      return;
    }

    const frame = requestAnimationFrame(() => {
      if (window.location.hash !== hash) return;
      // Next can retain hidden streamed copies outside the live page with the same IDs.
      const target = Array.from(document.querySelectorAll<HTMLElement>("#app-main [id]"))
        .find((element) => element.id === id);
      if (!target) return;
      const bounds = target.getBoundingClientRect();
      // Streaming can clamp a reload's restored scroll to a nonzero position before this section exists.
      // Honor the fragment on direct visits and reloads; back/forward restoration stays with the browser.
      if (bounds.height > 0 && (bounds.bottom <= 0 || bounds.top >= window.innerHeight)) {
        target.scrollIntoView({ block: "start", behavior: "instant" });
      }
    });

    return () => cancelAnimationFrame(frame);
  }, []);

  return null;
}
