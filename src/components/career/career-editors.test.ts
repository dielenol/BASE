/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProfileEditor, emptyProfile } from "./profile-editor";
import { ResumeManager, resumeFromProfile } from "./resume-manager";
import { CaseEditor, emptyCase } from "./case-editor";
import { ApplicationManager } from "./application-manager";
import type { CareerWorkspace } from "@/modules/career/repository";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
function json(value: unknown, status = 200) { return new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } }); }
describe("career editors", () => {
  it("preserves edited profile values after a failed save and retries the same content", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(json({ error: "unavailable" }, 500)).mockResolvedValueOnce(json({ profile: {} }));
    vi.stubGlobal("fetch", fetch);
    const saved = vi.fn();
    render(createElement(ProfileEditor, { initialContent: emptyProfile, featuredCaseIds: ["case-id"], onSaved: saved }));
    fireEvent.change(screen.getByLabelText("이름"), { target: { value: "지원자" } });
    fireEvent.change(screen.getByLabelText("비공개 메모"), { target: { value: "협상 조건" } });
    fireEvent.click(screen.getByRole("button", { name: "경력 자료 저장" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("입력 내용을 유지");
    expect(screen.getByLabelText("이름")).toHaveValue("지원자");
    expect(screen.getByLabelText("비공개 메모")).toHaveValue("협상 조건");
    expect(saved).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "경력 자료 저장" }));
    await waitFor(() => expect(saved).toHaveBeenCalledOnce());
    const payload = JSON.parse(fetch.mock.calls[1][1].body as string);
    expect(payload.content.name).toBe("지원자");
    expect(payload.featuredCaseIds).toEqual(["case-id"]);
  });
  it("keeps experience ordering and rows in profile payload", async () => {
    const fetch = vi.fn().mockResolvedValue(json({ profile: {} })); vi.stubGlobal("fetch", fetch);
    const experiences = [{ company: "첫 회사", role: "개발", startDate: "2020", endDate: "2022", summary: "첫 성과" }, { company: "다음 회사", role: "리드", startDate: "2022", endDate: "", summary: "다음 성과" }];
    render(createElement(ProfileEditor, { initialContent: { ...emptyProfile, experiences }, featuredCaseIds: [], onSaved: vi.fn() }));
    fireEvent.click(screen.getByRole("button", { name: "경력 1 아래로" }));
    fireEvent.click(screen.getByRole("button", { name: "경력 자료 저장" }));
    await waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    expect(JSON.parse(fetch.mock.calls[0][1].body as string).content.experiences.map((e: { company: string }) => e.company)).toEqual(["다음 회사", "첫 회사"]);
  });
  it("copies only public career fields into a resume and preserves selected case order", () => {
    const profile = { ...emptyProfile, name: "지원자", privateNotes: "비밀", salaryExpectation: "협상", targetRole: "private", publicEmail: "public@example.com", skills: ["React"] };
    const cases = [{ id: "b", content: { ...emptyCase, title: "두 번째", summary: "성과 B", demoUrl: "https://example.com/b" }, source: null }, { id: "a", content: { ...emptyCase, title: "첫 번째", outcome: "성과 A", repositoryUrl: "https://example.com/a" }, source: null }];
    const content = resumeFromProfile(profile, cases);
    expect(content.projects.map((p) => p.title)).toEqual(["두 번째", "첫 번째"]);
    expect(content.projects[1].summary).toBe("성과 A");
    expect(content.publicEmail).toBe("public@example.com");
    expect(content).not.toHaveProperty("privateNotes"); expect(content).not.toHaveProperty("targetRole"); expect(content).not.toHaveProperty("salaryExpectation");
    content.skills.push("TypeScript"); expect(profile.skills).toEqual(["React"]);
  });
  it("retains case details and provenance after validation failure", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json({ error: "slug invalid" }, 400)));
    render(createElement(CaseEditor, { entry: { id: "case", content: { ...emptyCase, title: "사례", slug: "my-case" }, source: { type: "project", id: "source", title: "원본 프로젝트" } }, onSaved: vi.fn(), onClose: vi.fn() }));
    fireEvent.change(screen.getByLabelText("검토한 대안과 선택 이유"), { target: { value: "실측 결과로 선택" } });
    fireEvent.click(screen.getByRole("button", { name: "기술 사례 저장" }));
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(screen.getByLabelText("검토한 대안과 선택 이유")).toHaveValue("실측 결과로 선택");
    expect(screen.getByText(/가져온 원본: 원본 프로젝트/)).toBeVisible();
  });
  it("starts a fresh resume after saving a new draft instead of editing the saved record", async () => {
    const fetch = vi.fn().mockImplementation(() => Promise.resolve(json({ resume: { id: "saved-resume", name: "first", content: resumeFromProfile(emptyProfile, []) } })));
    vi.stubGlobal("fetch", fetch);
    const saved = vi.fn();
    render(createElement(ResumeManager, { resumes: [], versions: [], profile: emptyProfile, cases: [], onSaved: saved }));
    fireEvent.click(screen.getByRole("button", { name: "새 이력서" }));
    fireEvent.change(screen.getByLabelText("이력서 이름"), { target: { value: "첫 지원" } });
    fireEvent.click(screen.getByRole("button", { name: "이력서 초안 저장" }));
    await waitFor(() => expect(saved).toHaveBeenCalledOnce());
    await waitFor(() => expect(screen.getByRole("button", { name: "이력서 초안 저장" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "새 이력서" }));
    expect(screen.getByLabelText("이력서 이름")).toHaveValue("기본 이력서");
    fireEvent.change(screen.getByLabelText("이력서 이름"), { target: { value: "다음 지원" } });
    fireEvent.click(screen.getByRole("button", { name: "이력서 초안 저장" }));
    await waitFor(() => expect(saved).toHaveBeenCalledTimes(2));
    expect(fetch.mock.calls.map((call) => [call[0], call[1].method])).toEqual([["/api/v1/career/resumes", "POST"], ["/api/v1/career/resumes", "POST"]]);
    expect(JSON.parse(fetch.mock.calls[1][1].body as string).name).toBe("다음 지원");
  });
  it("creates a task for a historical activity without inheriting its past date as the task deadline", async () => {
    const fetch = vi.fn().mockResolvedValue(json({ task: { id: "task" } })); vi.stubGlobal("fetch", fetch);
    const data = { profile: { content: emptyProfile, featuredCaseIds: [] }, cases: [], resumes: [], versions: [], applications: [{ id: "application", company: "회사", role: "개발", jobUrl: "", jobDescription: "", deadline: null, interest: "", stage: "saved", outcome: null, contactName: "", contactEmail: "", notes: "", submission: null }], activities: [{ id: "activity", applicationId: "application", kind: "note", title: "과거 기록", notes: "복기", occurredOn: "2020-01-01", taskId: null, eventId: null, updatedAt: "2020-01-01" }], tasks: [], events: [], calendars: [], sources: [], googleConnected: false } as unknown as CareerWorkspace;
    const saved = vi.fn();
    render(createElement(ApplicationManager, { data, onSaved: saved, initialApplicationId: "application" }));
    expect(screen.getByLabelText("새 할 일 마감일")).toHaveTextContent("날짜 선택");
    fireEvent.click(screen.getByRole("button", { name: "할 일 만들고 연결" }));
    await waitFor(() => expect(saved).toHaveBeenCalledOnce());
    const payload = JSON.parse(fetch.mock.calls[0][1].body as string);
    expect(payload).toMatchObject({ title: "과거 기록", dueOn: null });
    expect(payload).not.toHaveProperty("occurredOn");
  });

});
