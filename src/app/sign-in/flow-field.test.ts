/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FlowField } from "./flow-field";
import { LandingMotion, MotionToggle } from "./landing-motion";
import { asContext, fakeContext, installFrames } from "./test-support";

const { pulses } = vi.hoisted(() => ({ pulses: [] as { x: number; y: number }[] }));

vi.mock("./flow-field-simulation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./flow-field-simulation")>();
  return {
    ...actual,
    createFlowSimulation: (options: Parameters<typeof actual.createFlowSimulation>[0]) => {
      const simulation = actual.createFlowSimulation(options);
      return {
        ...simulation,
        pulse: (x: number, y: number) => {
          pulses.push({ x, y });
          simulation.pulse(x, y);
        },
      };
    },
  };
});

/** Browsers mark mouse, pen and first-finger events primary; jsdom defaults isPrimary to false. */
function press(clientX: number, clientY: number, init: PointerEventInit = {}) {
  return { isPrimary: true, pointerType: "mouse", clientX, clientY, ...init };
}

function renderScene() {
  const view = render(createElement(LandingMotion, null, createElement(MotionToggle), createElement(FlowField)));
  const canvas = view.container.querySelector("canvas");
  const host = canvas?.parentElement;
  if (!canvas || !host) throw new Error("FlowField did not render inside a host element.");
  return { ...view, canvas, host };
}

describe("flow field", () => {
  let frames: ReturnType<typeof installFrames>;
  let context: ReturnType<typeof fakeContext>;
  let resizeObservers: { disconnect: ReturnType<typeof vi.fn> }[];
  let intersections: { callback: IntersectionObserverCallback; disconnect: ReturnType<typeof vi.fn> }[];

  beforeEach(() => {
    frames = installFrames();
    context = fakeContext();
    resizeObservers = [];
    intersections = [];
    pulses.length = 0;
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(asContext(context));
    Object.defineProperty(HTMLCanvasElement.prototype, "clientWidth", { configurable: true, get: () => 1_200 });
    Object.defineProperty(HTMLCanvasElement.prototype, "clientHeight", { configurable: true, get: () => 800 });
    vi.stubGlobal("ResizeObserver", class {
      disconnect = vi.fn();
      observe = vi.fn();
      constructor() {
        resizeObservers.push(this);
      }
    });
    vi.stubGlobal("IntersectionObserver", class {
      disconnect = vi.fn();
      observe = vi.fn();
      constructor(public callback: IntersectionObserverCallback) {
        intersections.push(this);
      }
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(HTMLCanvasElement.prototype, "clientWidth");
    Reflect.deleteProperty(HTMLCanvasElement.prototype, "clientHeight");
  });

  it("animates the decorative flow while the landing is in motion", () => {
    const { canvas } = renderScene();
    expect(canvas).toHaveAttribute("aria-hidden", "true");
    expect(canvas).toHaveAttribute("data-flow-state", "running");
    expect(canvas.width).toBeGreaterThan(0);

    const cleared = context.clearRect.mock.calls.length;
    frames.flush(16, 2);
    expect(context.clearRect.mock.calls.length).toBeGreaterThan(cleared);
  });

  it("stops drawing while paused and picks up again on play", () => {
    const { canvas } = renderScene();
    frames.flush();

    fireEvent.click(screen.getByRole("button", { name: "모션 일시정지" }));
    expect(canvas).toHaveAttribute("data-flow-state", "paused");
    expect(frames.cancel).toHaveBeenCalled();
    const paused = context.clearRect.mock.calls.length;
    frames.flush();
    expect(context.clearRect.mock.calls.length).toBe(paused);

    fireEvent.click(screen.getByRole("button", { name: "모션 재생" }));
    expect(canvas).toHaveAttribute("data-flow-state", "running");
    frames.flush();
    expect(context.clearRect.mock.calls.length).toBeGreaterThan(paused);
  });

  it("paints a single settled frame instead of animating under reduced motion", () => {
    vi.stubGlobal("matchMedia", vi.fn((query: string) => ({
      matches: query.includes("reduce"),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })));
    const { canvas } = renderScene();
    expect(canvas).toHaveAttribute("data-flow-state", "still");
    expect(frames.request).not.toHaveBeenCalled();
    expect(context.stroke).toHaveBeenCalled();
    expect(context.clearRect).toHaveBeenCalledTimes(1);
  });

  it("rests while the hero is scrolled out of view", () => {
    const { canvas } = renderScene();
    expect(intersections).toHaveLength(1);
    act(() => intersections[0].callback([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(canvas).toHaveAttribute("data-flow-state", "idle");
    expect(frames.cancel).toHaveBeenCalled();
  });

  it("rests while the tab is hidden and resumes when it returns", () => {
    const { canvas } = renderScene();
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(canvas).toHaveAttribute("data-flow-state", "idle");
    expect(frames.cancel).toHaveBeenCalled();

    visibility.mockReturnValue("visible");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(canvas).toHaveAttribute("data-flow-state", "running");
  });

  it("ripples on a background tap but not on drags, cancelled presses or controls", () => {
    const { host } = renderScene();
    fireEvent.pointerDown(host, press(100, 100));
    fireEvent.pointerUp(host, press(104, 103));
    expect(pulses).toHaveLength(1);

    fireEvent.pointerDown(host, press(100, 100));
    fireEvent.pointerUp(host, press(100, 160));
    fireEvent.pointerDown(host, press(50, 50));
    fireEvent.pointerCancel(host);
    fireEvent.pointerUp(host, press(50, 50));
    const toggle = screen.getByRole("button", { name: "모션 일시정지" });
    fireEvent.pointerDown(toggle, press(5, 5));
    fireEvent.pointerUp(toggle, press(5, 5));
    expect(pulses).toHaveLength(1);
  });

  it("drops presses released outside the hero, secondary buttons, extra fingers and taps while paused", () => {
    const { host } = renderScene();
    fireEvent.pointerDown(host, press(100, 100));
    fireEvent.pointerLeave(host);
    fireEvent.pointerUp(host, press(102, 101));
    fireEvent.pointerDown(host, press(100, 100, { button: 2 }));
    fireEvent.pointerUp(host, press(100, 100, { button: 2 }));
    fireEvent.pointerDown(host, press(100, 100, { pointerType: "touch", isPrimary: false }));
    fireEvent.pointerUp(host, press(100, 100, { pointerType: "touch", isPrimary: false }));
    expect(pulses).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "모션 일시정지" }));
    fireEvent.pointerDown(host, press(100, 100));
    fireEvent.pointerUp(host, press(100, 100));
    expect(pulses).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "모션 재생" }));
    fireEvent.pointerDown(host, press(100, 100));
    fireEvent.pointerUp(host, press(100, 100));
    expect(pulses).toHaveLength(1);
  });

  it("releases its frame, observers and pointer listeners on unmount", () => {
    const { host, unmount } = renderScene();
    const removeListener = vi.spyOn(host, "removeEventListener");
    frames.flush();
    expect(resizeObservers).toHaveLength(1);
    expect(intersections).toHaveLength(1);

    unmount();
    expect(frames.cancel).toHaveBeenCalled();
    expect(resizeObservers[0].disconnect).toHaveBeenCalled();
    expect(intersections[0].disconnect).toHaveBeenCalled();
    expect(removeListener.mock.calls.map(([type]) => type)).toEqual(
      expect.arrayContaining(["pointermove", "pointerleave", "pointerdown", "pointerup", "pointercancel"]),
    );
  });
});
