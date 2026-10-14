/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { createElement as h } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { PublicCareerCaseView, PublicPortfolioView } from "./public-portfolio";
import type { CareerCaseContent, PublicPortfolio } from "@/modules/career/types";

const imageId = "f9eff4a8-0fb5-4fb7-af72-29acf803dc74";
const content: CareerCaseContent = { title: "쿼리 개선 사례", slug: "sample", summary: "소개", problem: "문제", role: "역할", constraints: "제약", alternatives: "대안", solution: "**해결**", outcome: "결과", lessons: "회고", technologies: [], evidenceLinks: [], demoUrl: "", repositoryUrl: "", imageIds: [imageId] };
const snapshot: PublicPortfolio = { kind: "portfolio", profile: { name: "개발자", headline: "엔지니어", summary: "소개", publicEmail: "", links: [], skills: [] }, cases: [content] };
afterEach(cleanup);
describe("portfolio render access", () => {
  it("keeps anonymous assets and case navigation as the default", () => {
    render(h(PublicCareerCaseView, { content }));
    expect(screen.getByRole("img")).toHaveAttribute("src", `/api/v1/career/assets/${imageId}/public`);
    expect(screen.getByRole("heading", { name: content.title, level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "← 포트폴리오" })).toHaveAttribute("href", "/portfolio");
    expect(screen.getByText("해결", { selector: "strong" })).toBeInTheDocument();
  });
  it("uses authenticated asset requests and local anchors for private snapshot previews", () => {
    render(h("div", null, h(PublicPortfolioView, { snapshot, imageAccess: "private" }), h(PublicCareerCaseView, { content, imageAccess: "private" })));
    expect(screen.getByRole("img")).toHaveAttribute("src", `/api/v1/career/assets/${imageId}`);
    expect(screen.getByRole("link", { name: "사례 읽기" })).toHaveAttribute("href", "#case-sample");
    expect(screen.getByRole("link", { name: "← 포트폴리오" })).toHaveAttribute("href", "#career-portfolio");
    expect(screen.getByRole("heading", { name: content.title, level: 2 })).toBeInTheDocument();
  });
});
