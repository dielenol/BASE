/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AgentRunDto } from "@/modules/agent-runs/repository";
import { AgentAnswer } from "./agent-answer";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
const telemetry = { model: "gpt-6.1-sol", reasoningEffort: "high", elapsedMs: 1234, startedAt: "2026-10-22T00:00:00Z", finishedAt: "2026-10-22T00:00:01Z", usageScope: "turn" as const, usage: { inputTokens: 0, cachedInputTokens: 0, outputTokens: 9, reasoningOutputTokens: 4, totalTokens: 9 }, rateLimits: { observedAt: "2026-10-22T00:00:00Z", windows: [{ id: "primary", usedPercent: 23, windowMinutes: 300, resetsAt: "2026-10-22T05:00:00Z" }] } };
const action = { id: "action-1", kind: "knowledge_update", payloadHash: "abc123", status: "pending", applicationResult: null, payload: { input: { sourceId: "knowledge:note-1", contentMarkdown: "<script>unsafe()</script> 새 내용" }, preview: { operation: "replace", before: { title: "노트", content: "원래 내용" }, after: { title: "노트", content: "<script>unsafe()</script> 새 내용" }, sourceUrl: "/knowledge?noteId=note-1" } } };
const saved = { id: "run-1", status: "succeeded", result: { summary: "새 내용을 제안합니다.", recommendations: [], safetyWarnings: [] }, context: { tasks: [] }, progress: { revision: 2, phase: "finalizing", draftText: "완료 전 임시 답변", telemetry }, actions: [action], sources: [{ sourceId: "knowledge:note-1", title: "근거 노트", url: "/knowledge?noteId=note-1", excerpt: "검색된 내용" }] } as unknown as AgentRunDto;
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("reviewable assistant answer", () => {
  it("shows actual metadata, zero usage and shared account limits without adding token subsets", () => {
    render(createElement(AgentAnswer, { run: saved, refresh: vi.fn() }));
    expect(screen.getByText("gpt-6.1-sol")).toBeVisible();
    expect(screen.getByText("추론 강도: high")).toBeVisible();
    expect(screen.getByText("1.2초")).toBeVisible();
    expect(screen.getByText("토큰 9")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "실행 정보 펼치기" }));
    expect(screen.getByText(/입력 0 · 출력 9 · 합계 9/)).toBeVisible();
    expect(screen.getByText(/입력 중 캐시 0 · 출력 중 추론 4/)).toBeVisible();
    expect(screen.getByText("운영 계정 전체 한도")).toBeVisible();
    expect(screen.getByText(/300분 한도: 23% 사용/)).toBeVisible();
    expect(screen.queryByText("완료 전 임시 답변")).not.toBeInTheDocument();
  });
  it("keeps full before/after text safe, never applies automatically, and locks duplicate approvals", async () => {
    let finish: (response: Response) => void = () => {};
    const fetch = vi.fn().mockImplementation(() => new Promise<Response>((resolve) => { finish = resolve; }));
    vi.stubGlobal("fetch", fetch);
    const refresh = vi.fn().mockResolvedValue(undefined);
    const view = render(createElement(AgentAnswer, { run: saved, refresh }));
    expect(fetch).not.toHaveBeenCalled();
    expect(screen.getByText("<script>unsafe()</script> 새 내용")).toBeVisible();
    expect(view.container.querySelector("script")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "변경 전 전체 내용 확인" }));
    expect(screen.getByText("원래 내용")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "참고 자료 1개" }));
    expect(screen.getByRole("link", { name: "근거 노트" })).toHaveAttribute("href", "/knowledge?noteId=note-1");
    const approve = screen.getByRole("button", { name: "확인하고 반영" });
    fireEvent.click(approve); fireEvent.click(approve);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ expectedHash: "abc123" });
    await act(async () => finish(Response.json({ action: { ...action, status: "applied", applicationResult: { id: "note-1", url: "/knowledge?noteId=note-1", title: "반영한 노트" } } })));
    expect(await screen.findByRole("link", { name: "반영한 노트" })).toBeVisible();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "확인하고 반영" })).not.toBeInTheDocument();
  });
  it("labels interrupted partial text and preserves unknown telemetry as unmeasured", () => {
    render(createElement(AgentAnswer, { run: { ...saved, status: "cancelled", result: null, progress: { ...saved.progress!, draftText: "일부 작성한 내용", telemetry: { ...telemetry, model: null, reasoningEffort: null, elapsedMs: null, usage: { inputTokens: null, cachedInputTokens: null, outputTokens: null, reasoningOutputTokens: null, totalTokens: null }, rateLimits: null } } }, refresh: vi.fn() }));
    expect(screen.getByText("완료되지 않은 답변 · 중단 전 내용입니다.")).toBeVisible();
    expect(screen.getByText("일부 작성한 내용")).toBeVisible();
    expect(screen.getByText("토큰 미측정")).toBeVisible();
    expect(screen.getByText("추론 강도 미측정")).toBeVisible();
    expect(screen.queryByRole("button", { name: "확인하고 반영" })).not.toBeInTheDocument();
  });
  it("distinguishes the reported model default from an explicit effort", () => {
    const view = render(createElement(AgentAnswer, { run: { ...saved, progress: { ...saved.progress!, telemetry: { ...telemetry, reasoningEffort: null, defaultReasoningEffort: "medium" } } }, refresh: vi.fn() }));
    expect(screen.getByText("추론 강도: medium (모델 기본값)")).toBeVisible();
    view.rerender(createElement(AgentAnswer, { run: { ...saved, progress: { ...saved.progress!, telemetry: { ...telemetry, defaultReasoningEffort: "medium" } } }, refresh: vi.fn() }));
    expect(screen.getByText("추론 강도: high")).toBeVisible();
    expect(screen.queryByText(/모델 기본값/)).not.toBeInTheDocument();
  });
});

it("rejects a proposal without invoking approval or reporting a write receipt", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ action: { ...action, status: "rejected" } }));
  vi.stubGlobal("fetch", fetch);
  render(createElement(AgentAnswer, { run: saved, refresh: vi.fn().mockResolvedValue(undefined) }));
  fireEvent.click(screen.getByRole("button", { name: "변경 거절" }));
  expect(await screen.findByText("거절됨", { exact: true })).toBeVisible();
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0][0]).toBe("/api/v1/agent/actions/action-1/reject");
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ expectedHash: action.payloadHash });
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});

it("accepts an authoritative external approval and retains its receipt through a stale refresh", () => {
  const refresh = vi.fn();
  const view = render(createElement(AgentAnswer, { run: saved, refresh }));
  expect(screen.getByRole("button", { name: "확인하고 반영" })).toBeVisible();
  const applied = { ...saved, actions: [{ ...saved.actions[0], status: "applied" as const, applicationResult: { id: "note-1", url: "/knowledge?noteId=note-1", title: "다른 화면에서 반영한 노트" } }] };
  view.rerender(createElement(AgentAnswer, { run: applied, refresh }));
  expect(screen.getByRole("link", { name: "다른 화면에서 반영한 노트" })).toBeVisible();
  view.rerender(createElement(AgentAnswer, { run: saved, refresh }));
  expect(screen.getByRole("link", { name: "다른 화면에서 반영한 노트" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "확인하고 반영" })).not.toBeInTheDocument();
});
