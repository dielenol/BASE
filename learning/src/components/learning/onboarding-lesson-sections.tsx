"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** Reveal bookmarked steps after the server-rendered lessons are hydrated. */
export function OnboardingLessonSections({ children }: { children: ReactNode }) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const pathname = window.location.pathname;
    let frame: number | undefined;

    const revealFragment = () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
      if (window.location.pathname !== pathname) return;
      const hash = window.location.hash;
      let id: string;
      try {
        id = decodeURIComponent(hash.slice(1));
      } catch {
        return;
      }
      if (!id) return;

      // Scope lookup to the mounted lessons. Streaming can leave duplicate IDs
      // in hidden temporary DOM elsewhere in the document.
      const target = Array.from(container.querySelectorAll<HTMLElement>("[id]"))
        .find((element) => element.id === id && !element.closest("[hidden]"));
      if (!target) return;
      for (let ancestor: HTMLElement | null = target; ancestor && container.contains(ancestor); ancestor = ancestor.parentElement) {
        if (ancestor instanceof HTMLDetailsElement) ancestor.open = true;
      }

      // Wait for the opened disclosure to participate in layout before scrolling.
      frame = requestAnimationFrame(() => {
        frame = undefined;
        if (target.isConnected && window.location.hash === hash && window.location.pathname === pathname) {
          target.scrollIntoView({ block: "start", behavior: "instant" });
        }
      });
    };

    function repeatFragment(event: MouseEvent) {
      // Clicking the current fragment again does not emit hashchange. Preserve
      // native links and modified clicks, including opening a new browser tab.
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element
        ? event.target.closest<HTMLAnchorElement>("a[href]")
        : null;
      if (!anchor || anchor.hasAttribute("download") || (anchor.target && anchor.target !== "_self")) return;
      const url = new URL(anchor.href);
      if (url.origin === window.location.origin && url.pathname === pathname && url.search === window.location.search && url.hash === window.location.hash) {
        revealFragment();
      }
    }

    revealFragment();
    window.addEventListener("hashchange", revealFragment);
    window.addEventListener("popstate", revealFragment);
    window.addEventListener("click", repeatFragment);
    return () => {
      window.removeEventListener("hashchange", revealFragment);
      window.removeEventListener("popstate", revealFragment);
      window.removeEventListener("click", repeatFragment);
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
  }, []);

  return <div ref={containerRef} className="space-y-5">{children}</div>;
}
