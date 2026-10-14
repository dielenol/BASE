import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CareerProfileContent, ResumeContent } from "@/modules/career/types";
const read = vi.hoisted(() => vi.fn());
vi.mock("@/modules/auth/page", () => ({ requirePageUser: vi.fn().mockResolvedValue({ id: "owned-user" }) }));
vi.mock("@/modules/career/repository", () => ({ getCareerWorkspace: read, publicProfile: (p: CareerProfileContent) => ({ name: p.name, headline: p.headline, summary: p.summary, publicEmail: p.publicEmail, links: p.links, skills: p.skills }) }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); } }));
import PortfolioPreviewPage from "@/app/(app)/career/portfolio/preview/page";
import CareerSubmissionPage from "@/app/(app)/career/applications/[applicationId]/submission/page";

const a = "00000000-0000-4000-8000-000000000001", b = "00000000-0000-4000-8000-000000000002", app = "00000000-0000-4000-8000-000000000003";
const profile: CareerProfileContent = { name: "공개 소개 이름", headline: "개발자", summary: "공개 소개", publicEmail: "", links: [], skills: [], experiences: [], education: [], targetRole: "PRIVATE_TARGET", workPreference: "PRIVATE_WORK", salaryExpectation: "PRIVATE_SALARY", privateNotes: "PRIVATE_NOTES" };
const content = { title: "저장 사례", slug: "saved-case", summary: "저장된 요약", problem: "원래 문제", role: "역할", constraints: "", alternatives: "", solution: "고정한 해결 내용", outcome: "원래 결과", lessons: "", technologies: [], evidenceLinks: [], demoUrl: "", repositoryUrl: "", imageIds: [a] };
const resume: ResumeContent = { name: "제출 당시 이름", headline: "고정 소개", summary: "고정 이력서", publicEmail: "", links: [], skills: [], experiences: [], education: [], projects: [] };
beforeEach(() => read.mockReset());
describe("private career previews", () => {
  it("renders only selected saved cases in order with private images and no publication URLs", async () => {
    read.mockResolvedValue({ profile: { content: profile, featuredCaseIds: [a] }, cases: [{ id: a, content }, { id: b, content: { ...content, slug: "second-case", title: "두 번째 사례", imageIds: [] } }] });
    const markup = renderToStaticMarkup(await PortfolioPreviewPage({ searchParams: Promise.resolve({ caseIds: `${b},${a}` }) }));
    expect(read).toHaveBeenCalledWith("owned-user");
    expect(markup.indexOf("두 번째 사례")).toBeLessThan(markup.indexOf("저장 사례"));
    expect(markup).toContain(`/api/v1/career/assets/${a}`); expect(markup).not.toContain(`/api/v1/career/assets/${a}/public`);
    expect(markup).toContain('href="#case-saved-case"'); expect(markup).not.toContain('href="/portfolio/');
    for (const marker of ["PRIVATE_TARGET", "PRIVATE_WORK", "PRIVATE_SALARY", "PRIVATE_NOTES"]) expect(markup).not.toContain(marker);
  });
  it("rejects malformed selections and cases missing from the owned workspace", async () => {
    read.mockResolvedValue({ profile: { content: profile, featuredCaseIds: [] }, cases: [{ id: a, content }] });
    await expect(PortfolioPreviewPage({ searchParams: Promise.resolve({ caseIds: "not-an-id" }) })).rejects.toThrow("NOT_FOUND");
    await expect(PortfolioPreviewPage({ searchParams: Promise.resolve({ caseIds: [a, b] }) })).rejects.toThrow("NOT_FOUND");
    await expect(PortfolioPreviewPage({ searchParams: Promise.resolve({ caseIds: b }) })).rejects.toThrow("NOT_FOUND");
  });
  it("reads the immutable submitted resume and case even when current drafts changed", async () => {
    const submission = { submittedAt: "2026-10-14T00:00:00Z", resumeVersionId: b, resumeName: "제출 버전", resume, portfolio: { kind: "portfolio", profile: { name: "제출 소개", headline: "", summary: "", publicEmail: "", links: [], skills: [] }, cases: [content] }, submittedUrl: "https://example.com/submitted", fileName: "submitted.pdf" };
    read.mockResolvedValue({ applications: [{ id: app, company: "지원 회사", submission }], cases: [{ id: a, content: { ...content, solution: "CHANGED_DRAFT_CASE" } }], versions: [], resumes: [{ id: b, content: { ...resume, name: "CHANGED_DRAFT_RESUME" } }], profile: { content: { ...profile, name: "CHANGED_DRAFT_PROFILE" } } });
    const markup = renderToStaticMarkup(await CareerSubmissionPage({ params: Promise.resolve({ applicationId: app }) }));
    expect(markup).toContain("제출 당시 이름"); expect(markup).toContain("고정한 해결 내용"); expect(markup).toContain("submitted.pdf"); expect(markup).toContain('href="https://example.com/submitted"');
    expect(markup).not.toContain("CHANGED_DRAFT_CASE"); expect(markup).not.toContain("CHANGED_DRAFT_RESUME"); expect(markup).not.toContain("CHANGED_DRAFT_PROFILE");
    expect(markup).toContain(`/api/v1/career/assets/${a}`); expect(markup).not.toContain(`/api/v1/career/assets/${a}/public`);
  });
  it("does not substitute current draft data when an application has no frozen submission", async () => {
    read.mockResolvedValue({ applications: [{ id: app, company: "지원 회사", submission: null }], resumes: [{ content: resume }] });
    await expect(CareerSubmissionPage({ params: Promise.resolve({ applicationId: app }) })).rejects.toThrow("NOT_FOUND");
    await expect(CareerSubmissionPage({ params: Promise.resolve({ applicationId: b }) })).rejects.toThrow("NOT_FOUND");
  });
});
