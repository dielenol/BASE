import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OnboardingLessonSections } from "@learning/components/learning/onboarding-lesson-sections";

const frames = new Map<number, FrameRequestCallback>();
let nextFrame = 0;
let scroll: ReturnType<typeof vi.spyOn>;

function flushFrames() {
  const queued = Array.from(frames.values());
  frames.clear();
  act(() => queued.forEach((callback) => callback(0)));
}

function navigate(hash: string, event = "hashchange") {
  window.history.replaceState(null, "", `/learning/start${hash}`);
  fireEvent(window, new Event(event));
}

function Lessons() {
  return (
    <>
      <a href="#week0-git-return-project">Git 복귀로 이동</a>
      <OnboardingLessonSections>
        <details open>
          <summary>환경 준비</summary>
          <div id="week0-environment">환경 설명</div>
        </details>
        <details>
          <summary>Git 실습</summary>
          <div id="week0-git">
            <ol><li id="week0-git-return-project">프로젝트 복귀</li></ol>
          </div>
        </details>
        <details>
          <summary>DB 실습</summary>
          <div id="week0-database">DB 설명</div>
        </details>
      </OnboardingLessonSections>
    </>
  );
}

beforeEach(() => {
  window.history.replaceState(null, "", "/learning/start");
  frames.clear();
  nextFrame = 0;
  vi.stubGlobal("requestAnimationFrame", vi.fn((callback: FrameRequestCallback) => {
    const id = ++nextFrame;
    frames.set(id, callback);
    return id;
  }));
  vi.stubGlobal("cancelAnimationFrame", vi.fn((id: number) => frames.delete(id)));
  scroll = vi.spyOn(HTMLElement.prototype, "scrollIntoView");
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("OnboardingLessonSections", () => {
  it("opens a bookmarked step on mount and scrolls after its disclosure is opened", () => {
    window.history.replaceState(null, "", "/learning/start#week0-git-return-project");
    render(<Lessons />);
    const target = screen.getByText("프로젝트 복귀");
    expect(target.closest("details")).toHaveAttribute("open");
    expect(screen.getByText("환경 준비").closest("details")).toHaveAttribute("open");
    expect(scroll).not.toHaveBeenCalled();
    flushFrames();
    expect(scroll).toHaveBeenCalledExactlyOnceWith({ block: "start", behavior: "instant" });
    expect(scroll.mock.instances[0]).toBe(target);
  });

  it("follows lesson hashes and history traversal without collapsing other lessons", () => {
    render(<Lessons />);
    const git = screen.getByText("Git 실습").closest("details")!;
    const database = screen.getByText("DB 실습").closest("details")!;
    navigate("#week0-git");
    flushFrames();
    expect(git.open).toBe(true);
    expect(scroll.mock.instances.at(-1)).toBe(screen.getByText("프로젝트 복귀").parentElement!.parentElement);
    navigate("#week0-database", "popstate");
    flushFrames();
    expect(database.open).toBe(true);
    expect(git.open).toBe(true);
    expect(scroll.mock.instances.at(-1)).toBe(screen.getByText("DB 설명"));
    navigate("#week0-git-return-project", "popstate");
    flushFrames();
    expect(scroll.mock.instances.at(-1)).toBe(screen.getByText("프로젝트 복귀"));
  });

  it("preserves manual toggles and reveals a repeated current-fragment link", () => {
    window.history.replaceState(null, "", "/learning/start#week0-git-return-project");
    render(<Lessons />);
    flushFrames();
    const git = screen.getByText("Git 실습").closest("details")!;
    // Native details handles manual disclosure; no hash event should reopen it.
    fireEvent.click(screen.getByText("Git 실습"));
    expect(git.open).toBe(false);
    flushFrames();
    expect(git.open).toBe(false);
    fireEvent.click(screen.getByRole("link", { name: "Git 복귀로 이동" }));
    expect(git.open).toBe(true);
    flushFrames();
    expect(scroll).toHaveBeenCalledTimes(2);
    expect(scroll.mock.instances.at(-1)).toBe(screen.getByText("프로젝트 복귀"));
  });

  it("resolves the mounted container despite duplicate hidden streaming IDs", () => {
    window.history.replaceState(null, "", "/learning/start#week0-git-return-project");
    const hidden = document.createElement("div");
    hidden.hidden = true;
    hidden.innerHTML = '<details><div id="week0-git-return-project">temporary content</div></details>';
    document.body.prepend(hidden);
    try {
      render(<Lessons />);
      flushFrames();
      expect(scroll.mock.instances[0]).toBe(screen.getByText("프로젝트 복귀"));
      expect(hidden.querySelector("details")).not.toHaveAttribute("open");
    } finally {
      hidden.remove();
    }
  });

  it.each(["", "#week0-missing", "#%E0%A4%A", "#week0-checklist", "#%22%5D%5Bid%5D"])(
    "ignores absent or malformed targets: %s", (hash) => {
      window.history.replaceState(null, "", `/learning/start${hash}`);
      render(<Lessons />);
      flushFrames();
      expect(scroll).not.toHaveBeenCalled();
      expect(screen.getByText("Git 실습").closest("details")).not.toHaveAttribute("open");
    },
  );

  it("cancels stale work during fast fragment changes and ignores another page's history", () => {
    render(<Lessons />);
    navigate("#week0-git-return-project");
    navigate("#week0-database");
    expect(frames.size).toBe(1);
    flushFrames();
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll.mock.instances[0]).toBe(screen.getByText("DB 설명"));
    window.history.replaceState(null, "", "/learning/roadmap#week0-git");
    fireEvent(window, new Event("popstate"));
    flushFrames();
    expect(scroll).toHaveBeenCalledTimes(1);
  });

  it("releases event handlers and the pending frame on unmount, including Strict Mode", () => {
    window.history.replaceState(null, "", "/learning/start#week0-git-return-project");
    const removed = vi.spyOn(window, "removeEventListener");
    const { unmount } = render(<StrictMode><Lessons /></StrictMode>);
    expect(frames.size).toBe(1);
    unmount();
    expect(frames.size).toBe(0);
    for (const event of ["hashchange", "popstate", "click"]) {
      expect(removed).toHaveBeenCalledWith(event, expect.any(Function));
    }
    navigate("#week0-database");
    flushFrames();
    expect(scroll).not.toHaveBeenCalled();
  });
});
