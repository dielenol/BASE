import { cleanup, render } from "@testing-library/react";
import { createElement } from "react";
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
  replace.mockClear();
  window.history.replaceState(null, "", "/learning/roadmap?route=frontend-career");
});
afterEach(cleanup);

describe("roadmap URL synchronization", () => {
  it("pins the chosen default in place without fetching or losing other query values", () => {
    window.history.replaceState(null, "", "/learning/roadmap?route=frontend-career&error=retained");
    const history = vi.spyOn(window.history, "replaceState");
    mountStage("second");
    expect(window.location.search).toBe("?route=frontend-career&error=retained&stage=second");
    expect(history).toHaveBeenCalledOnce();
    expect(replace).not.toHaveBeenCalled();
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
    expect(window.location.search).toBe("?route=frontend-career&stage=first");
    expect(window.location.hash).toBe("#%invalid");
    expect(replace).not.toHaveBeenCalled();
  });
});
