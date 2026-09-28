/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { act, cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { greetingFor, LocalClock, TimeGreeting } from "./local-time";

describe("local time", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("greets by the local time of day", () => {
    expect(greetingFor(5)).toBe("좋은 아침이에요. 다시 만나 반가워요.");
    expect(greetingFor(10)).toBe("좋은 아침이에요. 다시 만나 반가워요.");
    expect(greetingFor(11)).toBe("좋은 오후예요. 다시 만나 반가워요.");
    expect(greetingFor(16)).toBe("좋은 오후예요. 다시 만나 반가워요.");
    expect(greetingFor(17)).toBe("편안한 저녁이에요. 다시 만나 반가워요.");
    expect(greetingFor(21)).toBe("편안한 저녁이에요. 다시 만나 반가워요.");
    expect(greetingFor(22)).toBe("고요한 밤이에요. 다시 만나 반가워요.");
    expect(greetingFor(4)).toBe("고요한 밤이에요. 다시 만나 반가워요.");
  });

  it("follows the device clock and flips right at the minute boundary", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 8, 28, 10, 59, 30));
    render(createElement("div", null, createElement(TimeGreeting), createElement(LocalClock)));
    expect(screen.getByText("좋은 아침이에요. 다시 만나 반가워요.")).toBeInTheDocument();
    expect(screen.getByText("10:59").tagName).toBe("TIME");

    act(() => {
      vi.advanceTimersByTime(29_000);
    });
    expect(screen.getByText("10:59")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1_100);
    });
    expect(screen.getByText("좋은 오후예요. 다시 만나 반가워요.")).toBeInTheDocument();
    expect(screen.getByText("11:00")).toHaveAttribute("datetime", new Date(2026, 8, 28, 11, 0).toISOString());

    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.getByText("11:01")).toBeInTheDocument();
  });

  it("catches up as soon as a throttled background tab becomes visible", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 8, 28, 16, 58, 10));
    render(createElement(LocalClock));
    expect(screen.getByText("16:58")).toBeInTheDocument();

    // Time moves on while the minute timer has not fired yet, as in a throttled tab.
    vi.setSystemTime(new Date(2026, 8, 28, 17, 3, 5));
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(screen.getByText("17:03")).toBeInTheDocument();
  });

  it("releases its minute timers and visibility listeners on unmount", () => {
    vi.useFakeTimers();
    const removeListener = vi.spyOn(document, "removeEventListener");
    const view = render(createElement("div", null, createElement(TimeGreeting), createElement(LocalClock)));
    expect(vi.getTimerCount()).toBe(2);

    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
    expect(removeListener.mock.calls.filter(([type]) => type === "visibilitychange")).toHaveLength(2);
    removeListener.mockRestore();
  });

  it("renders neutral placeholders on the server so hydration cannot disagree", () => {
    expect(renderToString(createElement(TimeGreeting))).toBe("반가워요, 다시 여기서.");
    expect(renderToString(createElement(LocalClock))).toContain("--:--");
  });
});
