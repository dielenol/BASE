/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LandingMotion, MotionToggle, useFrameLoop, useLandingMotion } from "./landing-motion";
import { installFrames } from "./test-support";

function FrameProbe({ active, onFrame }: { active: boolean; onFrame: (elapsed: number, delta: number) => void }) {
  useFrameLoop(active, onFrame);
  return null;
}

function MotionProbe() {
  const { paused, reducedMotion } = useLandingMotion();
  return createElement("output", null, `${paused ? "paused" : "playing"}/${reducedMotion ? "reduced" : "full"}`);
}

function fakeAnimation(iterations: number, timeline: AnimationTimeline | null = document.timeline) {
  return { timeline, effect: { getTiming: () => ({ iterations }) }, finish: vi.fn() };
}

describe("landing motion", () => {
  let frames: ReturnType<typeof installFrames>;

  beforeEach(() => {
    frames = installFrames();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(HTMLElement.prototype, "getAnimations");
  });

  it("pauses and resumes the whole landing from one toggle", () => {
    const { container } = render(createElement(LandingMotion, null, createElement(MotionToggle), createElement(MotionProbe)));
    const root = container.firstElementChild;
    expect(root).toHaveAttribute("data-motion-paused", "false");
    expect(screen.getByRole("status")).toHaveTextContent("playing/full");

    fireEvent.click(screen.getByRole("button", { name: "모션 일시정지" }));
    expect(root).toHaveAttribute("data-motion-paused", "true");
    expect(screen.getByRole("status")).toHaveTextContent("paused/full");

    fireEvent.click(screen.getByRole("button", { name: "모션 재생" }));
    expect(root).toHaveAttribute("data-motion-paused", "false");
    expect(screen.getByRole("button", { name: "모션 일시정지" })).not.toHaveAttribute("aria-pressed");
  });

  it("settles one-shot entrances on pause and leaves loops and scroll reveals to the stylesheet", () => {
    const entrance = fakeAnimation(1);
    const loop = fakeAnimation(Infinity);
    const scrollReveal = fakeAnimation(1, {} as AnimationTimeline);
    const getAnimations = vi.fn(() => [entrance, loop, scrollReveal]);
    Object.defineProperty(HTMLElement.prototype, "getAnimations", { configurable: true, value: getAnimations });
    render(createElement(LandingMotion, null, createElement(MotionToggle)));
    expect(getAnimations).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "모션 일시정지" }));
    expect(getAnimations).toHaveBeenCalledWith({ subtree: true });
    expect(entrance.finish).toHaveBeenCalledOnce();
    expect(loop.finish).not.toHaveBeenCalled();
    expect(scrollReveal.finish).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "모션 재생" }));
    expect(entrance.finish).toHaveBeenCalledOnce();
  });

  it("follows the reduced-motion preference", () => {
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
    render(createElement(LandingMotion, null, createElement(MotionProbe)));
    expect(screen.getByRole("status")).toHaveTextContent("playing/reduced");
  });

  it("runs frames only while active and keeps elapsed time across pauses", () => {
    const onFrame = vi.fn();
    const { rerender } = render(createElement(FrameProbe, { active: true, onFrame }));
    frames.flush(1_000);
    frames.flush(20);
    expect(onFrame.mock.calls).toEqual([[16, 16], [36, 20]]);

    rerender(createElement(FrameProbe, { active: false, onFrame }));
    expect(frames.cancel).toHaveBeenCalled();
    expect(frames.pending()).toBe(0);

    rerender(createElement(FrameProbe, { active: true, onFrame }));
    frames.flush(5_000);
    expect(onFrame).toHaveBeenLastCalledWith(52, 16);
  });

  it("clamps long frame gaps so a throttled tab resumes without a jump", () => {
    const onFrame = vi.fn();
    render(createElement(FrameProbe, { active: true, onFrame }));
    frames.flush(16);
    frames.flush(900);
    expect(onFrame).toHaveBeenLastCalledWith(66, 50);
  });
});
