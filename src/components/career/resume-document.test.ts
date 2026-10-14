/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement as h } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ResumeDocument } from "./resume-document";
const content = { name: "개발자", headline: "엔지니어", summary: "경험", publicEmail: "contact@example.com", links: [], skills: ["TS"], experiences: [], education: [], projects: [{ title: "프로젝트", summary: "소개", url: "javascript:alert(1)" }] };
afterEach(cleanup);
describe("ResumeDocument", () => {
  it("renders frozen content and prints through the shared button", () => {
    const print = vi.spyOn(window, "print").mockImplementation(() => undefined);
    render(h(ResumeDocument, { content, printButton: true }));
    expect(screen.getByRole("heading", { name: "개발자", level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "contact@example.com" })).toHaveAttribute("href", "mailto:contact@example.com");
    expect(screen.queryByRole("link", { name: /javascript/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "인쇄 · PDF로 저장" }));
    expect(print).toHaveBeenCalledOnce(); print.mockRestore();
  });
});
