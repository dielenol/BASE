import { cleanup, render } from "@testing-library/react";
import { createElement, useLayoutEffect, useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RoadmapStageLocation } from "@learning/components/curricula/roadmap-stage-location";

const { replace, router } = vi.hoisted(() => {
  const replace = vi.fn();
  return { replace, router: { replace } };
});

vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

const stages = [
  { id: "first", requirementIds: ["requirement-first"] },
  { id: "second", requirementIds: ["requirement-second"] },
];

function mountStage(selectedStageId = "first") {
  return render(createElement(RoadmapStageLocation, { selectedStageId, stages }));
}

beforeEach(() => {
  vi.restoreAllMocks();
  replace.mockReset();
  window.history.replaceState(null, "", "/learning/roadmap?route=frontend-career&stage=first");
});
afterEach(cleanup);

describe("roadmap URL synchronization", () => {
  it("does not discard a stage click that starts before passive hydration effects run", () => {
    window.history.replaceState(null, "", "/learning/roadmap?route=frontend-career");
    const destination = "/learning/roadmap?route=frontend-career&stage=second#stage-second";
    type Navigation = { href: string; discarded: boolean };
    let pendingNavigation: Navigation | undefined;
    let clickedNavigation: Navigation | undefined;
    function navigate(href: string) {
      if (pendingNavigation) pendingNavigation.discarded = true;
      pendingNavigation = { href, discarded: false };
      return pendingNavigation;
    }
    replace.mockImplementation((href: string) => { navigate(href); });
    const replaceHistory = window.history.replaceState.bind(window.history);
    vi.spyOn(window.history, "replaceState").mockImplementation((data, unused, href) => {
      // Next's native-history integration dispatches RESTORE, which cancels a
      // still-pending Link navigation even if its RSC response later succeeds.
      if (pendingNavigation) pendingNavigation.discarded = true;
      replaceHistory(data, unused, href);
    });

    function HydratingRoadmap() {
      const link = useRef<HTMLAnchorElement>(null);
      // Replay the click after the hydrated children commit, before passive
      // effects. Keep its simulated RSC response pending until after render.
      useLayoutEffect(() => { link.current?.click(); }, []);
      return createElement("div", null,
        createElement(RoadmapStageLocation, { selectedStageId: "first", stages }),
        createElement("a", {
          ref: link,
          href: destination,
          onClick: (event) => {
            event.preventDefault();
            clickedNavigation = navigate(destination);
          },
        }, "다음 단계"),
      );
    }

    render(createElement(HydratingRoadmap));
    expect(clickedNavigation).toEqual({ href: destination, discarded: false });
    expect(pendingNavigation).toBe(clickedNavigation);
    // Resolve the user's response. A later normalization must not have
    // replaced or discarded this navigation.
    replaceHistory(null, "", pendingNavigation!.href);
    expect(window.location.pathname + window.location.search + window.location.hash).toBe(destination);
  });

  it("pins the chosen default through the router without losing other query values or scrolling", () => {
    window.history.replaceState(null, "", "/learning/roadmap?route=frontend-career&error=retained");
    const history = vi.spyOn(window.history, "replaceState");
    mountStage("second");
    expect(replace).toHaveBeenCalledExactlyOnceWith(
      "/learning/roadmap?route=frontend-career&error=retained&stage=second",
      { scroll: false },
    );
    expect(history).not.toHaveBeenCalled();
  });

  it("loads a bookmarked hidden requirement while retaining its fragment", () => {
    window.history.replaceState(null, "", "/learning/roadmap?route=frontend-career#requirement-second");
    mountStage();
    expect(replace).toHaveBeenCalledExactlyOnceWith("/learning/roadmap?route=frontend-career&stage=second#requirement-second");
  });

  it("responds to old stage fragment changes and removes listeners on unmount", () => {
    const mounted = mountStage();
    window.history.replaceState(null, "", "/learning/roadmap?route=frontend-career&stage=first#stage-second");
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    expect(replace).toHaveBeenCalledExactlyOnceWith("/learning/roadmap?route=frontend-career&stage=second#stage-second");
    mounted.unmount();
    replace.mockClear();
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    window.dispatchEvent(new PopStateEvent("popstate"));
    expect(replace).not.toHaveBeenCalled();
  });

  it("leaves valid history selections alone while the router loads their server content", () => {
    mountStage();
    window.history.replaceState(null, "", "/learning/roadmap?route=frontend-career&stage=second#stage-second");
    window.dispatchEvent(new PopStateEvent("popstate"));
    expect(window.location.search).toBe("?route=frontend-career&stage=second");
    expect(replace).not.toHaveBeenCalled();
  });

  it("does not rewrite a different page or curriculum during a history transition", () => {
    mountStage();
    for (const href of ["/learning/workshops/example", "/learning/roadmap?route=fullstack-ax&stage=other"]) {
      window.history.replaceState(null, "", href);
      window.dispatchEvent(new PopStateEvent("popstate"));
      expect(window.location.pathname + window.location.search).toBe(href);
    }
    expect(replace).not.toHaveBeenCalled();
  });

  it("normalizes duplicate and foreign stage values without navigating to unknown fragments", () => {
    window.history.replaceState(null, "", "/learning/roadmap?route=frontend-career&stage=first&stage=second#%invalid");
    mountStage();
    expect(replace).toHaveBeenCalledExactlyOnceWith(
      "/learning/roadmap?route=frontend-career&stage=first#%invalid",
      { scroll: false },
    );
  });
});
