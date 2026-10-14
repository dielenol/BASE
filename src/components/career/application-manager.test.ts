/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CareerWorkspace } from "@/modules/career/repository";
import { ApplicationManager } from "./application-manager";
import { emptyProfile } from "./profile-editor";

const activity = { id: "activity", applicationId: "application", kind: "note", title: "저장된 활동", notes: "저장된 메모", occurredOn: "2026-10-20", taskId: null, eventId: null, updatedAt: "2026-10-14T00:00:00Z" };
function workspace(): CareerWorkspace {
  return { profile: { content: emptyProfile, featuredCaseIds: [] }, cases: [], resumes: [], versions: [], applications: [{ id: "application", company: "회사", role: "개발", jobUrl: "", jobDescription: "", deadline: null, interest: "", stage: "saved", outcome: null, contactName: "", contactEmail: "", notes: "", submission: null }], activities: [activity], tasks: [{ id: "existing-task", title: "기존 준비 작업", status: "active" }], events: [], calendars: [{ id: "calendar", name: "개인", accessRole: "owner", timeZone: "Asia/Seoul", permissionLostAt: null }], sources: [], googleConnected: true } as unknown as CareerWorkspace;
}
function activityForm() { return within(screen.getByRole("button", { name: "활동 수정" }).closest("form")!); }
function response(value: unknown) { return new Response(JSON.stringify(value), { headers: { "content-type": "application/json" } }); }
beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class ResizeObserver { observe() {} unobserve() {} disconnect() {} });
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("career activity integration drafts", () => {
  it("blocks task and calendar creation while edited title and notes are unsaved, then uses persisted edits", async () => {
    const fetch = vi.fn().mockImplementation(() => Promise.resolve(response({ activity })));
    vi.stubGlobal("fetch", fetch);
    const onSaved = vi.fn();
    const data = workspace();
    const view = render(createElement(ApplicationManager, { data, onSaved, initialApplicationId: "application" }));
    const form = activityForm();
    expect(form.getByRole("button", { name: "할 일 만들고 연결" })).toBeEnabled();
    expect(form.getByRole("button", { name: "일정 만들고 연결" })).toBeEnabled();
    fireEvent.change(form.getByLabelText("활동 이름"), { target: { value: "수정한 면접 준비" } });
    fireEvent.change(form.getByLabelText("활동 메모"), { target: { value: "새 준비 내용" } });
    expect(form.getByRole("button", { name: "할 일 만들고 연결" })).toBeDisabled();
    expect(form.getByRole("button", { name: "일정 만들고 연결" })).toBeDisabled();
    expect(form.getByText("활동 변경 내용을 먼저 저장한 뒤 할 일이나 일정을 만들 수 있습니다.")).toBeVisible();
    fireEvent.click(form.getByRole("button", { name: "할 일 만들고 연결" }));
    expect(fetch).not.toHaveBeenCalled();
    expect(form.getByLabelText("활동 이름")).toHaveValue("수정한 면접 준비");
    expect(form.getByLabelText("활동 메모")).toHaveValue("새 준비 내용");
    fireEvent.click(form.getByRole("button", { name: "활동 수정" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(JSON.parse(fetch.mock.calls[0][1].body as string)).toMatchObject({ title: "수정한 면접 준비", notes: "새 준비 내용" });
    const persisted = { ...data, activities: [{ ...data.activities[0], title: "수정한 면접 준비", notes: "새 준비 내용", updatedAt: "2026-10-14T01:00:00Z" }] };
    view.rerender(createElement(ApplicationManager, { data: persisted, onSaved, initialApplicationId: "application" }));
    const savedForm = activityForm();
    expect(savedForm.getByRole("button", { name: "할 일 만들고 연결" })).toBeEnabled();
    expect(savedForm.getByRole("button", { name: "일정 만들고 연결" })).toBeEnabled();
    expect(savedForm.getByLabelText("활동 이름")).toHaveValue("수정한 면접 준비");
    expect(savedForm.getByLabelText("활동 메모")).toHaveValue("새 준비 내용");
    fireEvent.click(savedForm.getByRole("button", { name: "할 일 만들고 연결" }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(fetch.mock.calls[1][0]).toBe("/api/v1/career/activities/activity/task");
    expect(JSON.parse(fetch.mock.calls[1][1].body as string)).toMatchObject({ title: "수정한 면접 준비", notes: "새 준비 내용" });
  });
  it("also blocks an already-open calendar creation panel after an activity edit", async () => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    render(createElement(ApplicationManager, { data: workspace(), onSaved: vi.fn(), initialApplicationId: "application" }));
    const form = activityForm();
    fireEvent.click(form.getByRole("button", { name: "일정 만들고 연결" }));
    fireEvent.click(form.getByLabelText("일정을 만들 캘린더"));
    fireEvent.click(screen.getByRole("option", { name: "개인 (Asia/Seoul)" }));
    expect(form.getByRole("button", { name: "캘린더 일정 생성" })).toBeEnabled();
    fireEvent.change(form.getByLabelText("활동 메모"), { target: { value: "아직 저장하지 않은 일정 메모" } });
    expect(form.getByRole("button", { name: "캘린더 일정 생성" })).toBeDisabled();
    fireEvent.click(form.getByRole("button", { name: "캘린더 일정 생성" }));
    expect(fetch).not.toHaveBeenCalled();
    expect(form.getByLabelText("활동 메모")).toHaveValue("아직 저장하지 않은 일정 메모");
  });
  it("requires saving a selected existing link before creating a new integration", () => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    render(createElement(ApplicationManager, { data: workspace(), onSaved: vi.fn(), initialApplicationId: "application" }));
    const form = activityForm();
    fireEvent.click(form.getByLabelText("기존 할 일 연결"));
    fireEvent.click(screen.getByRole("option", { name: "기존 준비 작업" }));
    expect(form.getByRole("button", { name: "할 일 만들고 연결" })).toBeDisabled();
    expect(form.getByRole("button", { name: "일정 만들고 연결" })).toBeDisabled();
    expect(form.getByLabelText("기존 할 일 연결")).toHaveTextContent("기존 준비 작업");
    expect(fetch).not.toHaveBeenCalled();
  });

});
