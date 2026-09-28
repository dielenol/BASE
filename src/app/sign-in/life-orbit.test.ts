/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LandingMotion, MotionToggle } from "./landing-motion";
import { LifeOrbit } from "./life-orbit";
import { installFrames } from "./test-support";

function orbitNodes() {
  return [...screen.getByTestId("orbit-stage").querySelectorAll<HTMLElement>("[style*='--ox']")];
}

describe("life orbit", () => {
  let frames: ReturnType<typeof installFrames>;

  beforeEach(() => {
    frames = installFrames();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("places six domains on their rings and keeps the illustration decorative", () => {
    render(createElement(LifeOrbit));
    const stage = screen.getByTestId("orbit-stage");
    expect(stage).toHaveAttribute("aria-hidden", "true");
    expect(stage).toHaveAttribute("data-flow-anchor");
    expect(orbitNodes().map((node) => node.textContent)).toEqual(["할 일", "가계", "학습", "일정", "지식", "운동"]);
    for (const node of orbitNodes()) {
      expect(Number(node.style.getPropertyValue("--ox"))).toBeGreaterThan(0);
      expect(["1", "5"]).toContain(node.style.getPropertyValue("--oz"));
    }
    expect(screen.getByText("할 일, 시간, 일상. 나를 중심으로 연결되다.")).toBeVisible();
  });

  it("server-renders the same starting positions every time so hydration matches", () => {
    const markup = renderToString(createElement(LifeOrbit));
    expect(renderToString(createElement(LifeOrbit))).toBe(markup);
    expect(markup.match(/--ox:/g)).toHaveLength(6);
  });

  it("moves the domains along their rings every frame", () => {
    render(createElement(LifeOrbit));
    const [node] = orbitNodes();
    const start = node.style.getPropertyValue("--ox");
    frames.flush(50, 6);
    expect(node.style.getPropertyValue("--ox")).not.toBe(start);
  });

  it("eases the stage toward the pointer for parallax", () => {
    render(createElement(LifeOrbit));
    act(() => {
      window.dispatchEvent(Object.assign(new Event("pointermove"), { pointerType: "mouse", clientX: 0, clientY: 0 }));
    });
    frames.flush(50, 10);
    expect(Number(screen.getByTestId("orbit-stage").style.getPropertyValue("--mx"))).toBeLessThan(0);
  });

  it("holds every domain in place while motion is paused", () => {
    render(createElement(LandingMotion, null, createElement(MotionToggle), createElement(LifeOrbit)));
    frames.flush(50);
    fireEvent.click(screen.getByRole("button", { name: "모션 일시정지" }));
    expect(frames.cancel).toHaveBeenCalled();
    const positions = orbitNodes().map((node) => node.style.getPropertyValue("--ox"));
    frames.flush(50, 6);
    expect(orbitNodes().map((node) => node.style.getPropertyValue("--ox"))).toEqual(positions);
  });
});
