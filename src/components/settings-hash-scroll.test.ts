/** @vitest-environment jsdom */

import { act, cleanup, render } from "@testing-library/react";
import { createElement as h } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SettingsHashScroll } from "@/components/settings-hash-scroll";

let frame: FrameRequestCallback | undefined;
const cancelFrame = vi.fn();
const getNavigationEntries = vi.fn<Performance["getEntriesByType"]>();
const navigationEntriesDescriptor = Object.getOwnPropertyDescriptor(performance, "getEntriesByType");

beforeEach(() => {
  frame = undefined;
  window.history.replaceState(null, "", "/settings#settings-security");
  vi.stubGlobal("scrollY", 0);
  Object.defineProperty(performance, "getEntriesByType", {
    configurable: true,
    value: getNavigationEntries.mockReturnValue([]),
  });
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frame = callback;
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", cancelFrame.mockImplementation(() => { frame = undefined; }));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  cancelFrame.mockClear();
  if (navigationEntriesDescriptor) Object.defineProperty(performance, "getEntriesByType", navigationEntriesDescriptor);
  else Reflect.deleteProperty(performance, "getEntriesByType");
  getNavigationEntries.mockReset();
});

function renderPage(top = 1200, height = 120) {
  const view = render(h("div", null,
    h("div", { id: "settings-security", hidden: true }),
    h("main", { id: "app-main" }, h("section", { id: "settings-security" })),
    h(SettingsHashScroll),
  ));
  const target = view.container.querySelector<HTMLElement>("main section")!;
  vi.spyOn(target, "getBoundingClientRect").mockReturnValue(new DOMRect(0, top, 500, height));
  target.scrollIntoView = vi.fn();
  return { ...view, scroll: target.scrollIntoView };
}

function paint() {
  act(() => frame?.(0));
}

describe("SettingsHashScroll", () => {
  it("recovers a missed fragment jump using the live page instead of a hidden streamed copy", () => {
    const { scroll } = renderPage();
    paint();
    expect(scroll).toHaveBeenCalledExactlyOnceWith({ block: "start", behavior: "instant" });
  });

  it("recovers a fragment after reload restoration was clamped to a nonzero position", () => {
    const { scroll } = renderPage();
    vi.stubGlobal("scrollY", 316);
    paint();
    expect(scroll).toHaveBeenCalledExactlyOnceWith({ block: "start", behavior: "instant" });
  });

  it("preserves browser back/forward scroll restoration", () => {
    getNavigationEntries.mockReturnValue([{ type: "back_forward" } as PerformanceNavigationTiming]);
    const { scroll } = renderPage();
    vi.stubGlobal("scrollY", 316);
    paint();
    expect(scroll).not.toHaveBeenCalled();
  });

  it("does not jump to a fragment after navigation has changed", () => {
    const { scroll } = renderPage();
    window.history.replaceState(null, "", "/settings#settings-backup");
    paint();
    expect(scroll).not.toHaveBeenCalled();
  });

  it.each([[100, 120], [1200, 0]])("leaves a visible or unrendered target alone (%i, %i)", (top, height) => {
    const { scroll } = renderPage(top, height);
    paint();
    expect(scroll).not.toHaveBeenCalled();
  });

  it.each(["", "#%E0%A4%A", "#missing"])('ignores an absent, malformed or unknown fragment "%s"', (hash) => {
    window.history.replaceState(null, "", `/settings${hash}`);
    const { scroll } = renderPage();
    paint();
    expect(scroll).not.toHaveBeenCalled();
  });

  it("cancels pending recovery when the settings page unmounts", () => {
    const { unmount, scroll } = renderPage();
    unmount();
    paint();
    expect(cancelFrame).toHaveBeenCalledWith(1);
    expect(scroll).not.toHaveBeenCalled();
  });
});
