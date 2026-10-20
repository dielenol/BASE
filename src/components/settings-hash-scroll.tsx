"use client";

import { useEffect } from "react";

/** Restore a fragment jump missed while the server-rendered settings page was streaming. */
export function SettingsHashScroll() {
  useEffect(() => {
    const hash = window.location.hash;
    if (!hash) return;

    let id: string;
    try {
      id = decodeURIComponent(hash.slice(1));
    } catch {
      return;
    }

    const frame = requestAnimationFrame(() => {
      // Preserve history restoration and any scroll or navigation made before hydration finishes.
      if (window.scrollY !== 0 || window.location.hash !== hash) return;
      // Next can retain hidden streamed copies outside the live page with the same IDs.
      const target = Array.from(document.querySelectorAll<HTMLElement>("#app-main [id]"))
        .find((element) => element.id === id);
      if (!target) return;
      const bounds = target.getBoundingClientRect();
      if (bounds.height > 0 && (bounds.bottom <= 0 || bounds.top >= window.innerHeight)) {
        target.scrollIntoView({ block: "start", behavior: "instant" });
      }
    });

    return () => cancelAnimationFrame(frame);
  }, []);

  return null;
}
