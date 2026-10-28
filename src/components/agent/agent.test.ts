/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { hydrateRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AgentPlan, TodayAgent } from "./today-agent";
import { IntegrationSettings } from "./integration-settings";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });
const run = { id: "run-1", status: "queued", context: { timeZone: "Asia/Seoul", asOf: "2026-10-16T01:00:00Z", tasks: [] }, result: null };
const integration = { id: "integration-1", name: "내 Codex", scopes: ["read"], createdAt: "2026-10-18T00:00:00.000Z", expiresAt: "2099-01-01T00:00:00.000Z", revokedAt: null, lastUsedAt: null };
const appliedPlan = { id: "plan-1", runId: "run-1", status: "applied", payloadHash: "hash", expiresAt: "2099-01-01T00:00:00.000Z", preview: { period: { start: "2026-10-26", end: "2026-11-01" }, timeZone: "Asia/Seoul", proposals: [], skipped: [] }, selectedTaskIds: [], applicationResult: { timeBlockIds: [] }, syncStatus: "pending" };

describe("agent plan sync polling", () => {
  async function mountPlan(fetch: ReturnType<typeof vi.fn>) {
    vi.useFakeTimers();
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    vi.stubGlobal("fetch", fetch);
    let view: ReturnType<typeof render>;
    await act(async () => { view = render(createElement(AgentPlan, { runId: "run-1" })); });
    return view!;
  }

  it("offers an explicit retry after bounded reads without declaring sync failure", async () => {
    const fetch = vi.fn().mockImplementation(() => Promise.resolve(Response.json({ proposals: [appliedPlan] })));
    await mountPlan(fetch);
    await act(async () => { await vi.advanceTimersByTimeAsync(120_000); });
    expect(fetch).toHaveBeenCalledTimes(7);
    expect(screen.getByText(/자동 상태 확인을 잠시 멈췄습니다/)).toHaveTextContent("동기화는 계속될 수");
    const retry = screen.getByRole("button", { name: "동기화 상태 다시 확인" });
    expect(retry).toHaveAttribute("data-slot", "button");
    expect(retry).toHaveAttribute("data-size", "content");
    await act(async () => { await vi.advanceTimersByTimeAsync(300_000); });
    expect(fetch).toHaveBeenCalledTimes(7);
    fireEvent.click(retry);
    expect(screen.queryByRole("button", { name: "동기화 상태 다시 확인" })).not.toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
    expect(fetch).toHaveBeenCalledTimes(8);
  });

  it("stops when sync completes and aborts a pending read on unmount", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ proposals: [appliedPlan] })).mockResolvedValueOnce(Response.json({ proposals: [{ ...appliedPlan, syncStatus: "synced" }] }));
    const view = await mountPlan(fetch);
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
    expect(screen.getByText(/Google Calendar 동기화 완료/)).toBeVisible();
    await act(async () => { await vi.advanceTimersByTimeAsync(150_000); });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("button", { name: "동기화 상태 다시 확인" })).not.toBeInTheDocument();
    view.unmount();
    const stalled = vi.fn().mockResolvedValueOnce(Response.json({ proposals: [appliedPlan] })).mockImplementation(() => new Promise(() => {}));
    const pending = await mountPlan(stalled);
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
    const signal = stalled.mock.calls[1][1].signal as AbortSignal;
    pending.unmount();
    expect(signal.aborted).toBe(true);
  });

  it("ignores a delayed poll after a newer preview replaces the proposal", async () => {
    let resolvePoll: (response: Response) => void = () => {};
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ proposals: [appliedPlan] })).mockImplementationOnce(() => new Promise<Response>((resolve) => { resolvePoll = resolve; })).mockResolvedValueOnce(Response.json({ proposal: { ...appliedPlan, id: "plan-2", applicationResult: null, syncStatus: null } }));
    await mountPlan(fetch);
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "일정 배치 미리보기" })); });
    expect(screen.getByText("배치 가능한 추천 작업이 없습니다. 예상 시간과 빈 시간을 확인해주세요.")).toBeVisible();
    await act(async () => { resolvePoll(Response.json({ proposals: [{ ...appliedPlan, syncStatus: "synced" }] })); });
    expect(screen.queryByText(/Google Calendar 동기화 완료/)).not.toBeInTheDocument();
    expect(screen.getByText("배치 가능한 추천 작업이 없습니다. 예상 시간과 빈 시간을 확인해주세요.")).toBeVisible();
  });

  it("ignores a read aborted while hidden after another read resumes", async () => {
    let resolvePoll: (response: Response) => void = () => {};
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ proposals: [appliedPlan] })).mockImplementationOnce(() => new Promise<Response>((resolve) => { resolvePoll = resolve; })).mockImplementation(() => Promise.resolve(Response.json({ proposals: [appliedPlan] })));
    await mountPlan(fetch);
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
    const visibility = vi.spyOn(document, "visibilityState", "get");
    visibility.mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    expect((fetch.mock.calls[1][1].signal as AbortSignal).aborted).toBe(true);
    await act(async () => { await vi.advanceTimersByTimeAsync(5_000); });
    expect(fetch).toHaveBeenCalledTimes(2);
    visibility.mockReturnValue("visible");
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); await vi.advanceTimersByTimeAsync(0); });
    expect(fetch).toHaveBeenCalledTimes(3);
    await act(async () => { resolvePoll(Response.json({ proposals: [{ ...appliedPlan, syncStatus: "synced" }] })); });
    expect(screen.queryByText(/Google Calendar 동기화 완료/)).not.toBeInTheDocument();
    expect(screen.getByText(/Google Calendar 동기화 중입니다/)).toBeVisible();
  });
});
describe("agent browser lifecycle", () => {
  it("guards duplicate create clicks and preserves server error messages", async () => {
    let resolvePost: (response: Response) => void = () => {};
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ runs: [], enabled: true })).mockImplementation(() => new Promise<Response>((resolve) => { resolvePost = resolve; }));
    vi.stubGlobal("fetch", fetch);
    render(createElement(TodayAgent));
    const start = await screen.findByRole("button", { name: "오늘 정리" });
    fireEvent.click(start); fireEvent.click(start);
    expect(fetch).toHaveBeenCalledTimes(2);
    resolvePost(Response.json({ message: "Calendar 최신성을 확인해주세요.", error: "AGENT_CONTEXT_INCOMPLETE", details: { warnings: ["BASE에서 Calendar 동기화 후 다시 요청해주세요."] } }, { status: 409 }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Calendar 최신성을 확인해주세요.");
    expect(screen.getByText("BASE에서 Calendar 동기화 후 다시 요청해주세요.")).toBeVisible();
  });
  it("cleans up polling and aborts pending reads on unmount", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ runs: [run], enabled: true })).mockImplementation(() => new Promise(() => {}));
    vi.stubGlobal("fetch", fetch);
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    let view: ReturnType<typeof render>;
    await act(async () => { view = render(createElement(TodayAgent)); });
    expect(screen.getByRole("button", { name: "실행 취소" })).toBeVisible();
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
    expect(fetch).toHaveBeenCalledTimes(1);
    visibility.mockReturnValue("visible");
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); await vi.advanceTimersByTimeAsync(0); });
    expect(fetch).toHaveBeenCalledTimes(2);
    const signal = fetch.mock.calls[1][1].signal as AbortSignal;
    view!.unmount();
    expect(signal.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
  it("bounds active-run reads even when errors prevent server expiry recovery", async () => {
    vi.useFakeTimers();
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ runs: [run], enabled: true })).mockRejectedValue(new Error("offline"));
    vi.stubGlobal("fetch", fetch);
    await act(async () => { render(createElement(TodayAgent)); });
    await act(async () => { await vi.advanceTimersByTimeAsync(600_000); });
    const count = fetch.mock.calls.length;
    expect(count).toBeLessThan(25);
    expect(screen.getByText(/자동 상태 확인을 잠시 멈췄습니다/)).toHaveTextContent("실행은 계속될 수");
    await act(async () => { await vi.advanceTimersByTimeAsync(600_000); });
    expect(fetch).toHaveBeenCalledTimes(count);
    fireEvent.click(screen.getByRole("button", { name: "실행 상태 다시 확인" }));
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
    expect(fetch).toHaveBeenCalledTimes(count + 1);
  });
  it("reveals a newly issued token once and clears it when hidden or revoked", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (init?.method === "POST") return Promise.resolve(Response.json({ integration, token: "one-time-secret-token" }));
      if (init?.method === "DELETE") return Promise.resolve(Response.json({ ok: true }));
      return Promise.resolve(Response.json({ integrations: [], mcpUrl: "https://base.test/api/agent/mcp" }));
    }));
    render(createElement(IntegrationSettings));
    fireEvent.click(await screen.findByRole("button", { name: "읽기 전용 토큰 발급" }));
    expect(await screen.findByText("one-time-secret-token")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "토큰 숨기기" }));
    expect(screen.queryByText("one-time-secret-token")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "내 Codex 토큰 폐기" }));
    await waitFor(() => expect(screen.getByText("폐기됨")).toBeVisible());
    expect(localStorage.length).toBe(0);
  });
  it("renders connection details and existing connections in the initial server HTML", () => {
    const html = renderToString(createElement(IntegrationSettings, {
      initialSettings: { integrations: [integration], mcpUrl: "https://base.test/api/agent/mcp" },
      timeZone: "America/Los_Angeles",
    }));
    expect(html).toContain("https://base.test/api/agent/mcp");
    expect(html).toContain("agent-integration-name");
    expect(html).toContain("내 Codex 토큰 폐기");
    expect(html).toContain("98. 12. 31.");
    expect(html).not.toContain("연결 목록을 불러오는 중");
  });
  it("uses the user's time zone for an expiry crossing midnight in Seoul", () => {
    const html = renderToString(createElement(IntegrationSettings, {
      initialSettings: { integrations: [{ ...integration, expiresAt: "2099-01-01T18:00:00.000Z" }], mcpUrl: "https://base.test/api/agent/mcp" },
      timeZone: "Asia/Seoul",
    }));
    expect(html).toContain("99. 1. 2.");
  });
  it("hydrates an expiry boundary without mismatched labels and refreshes after mount", async () => {
    vi.useFakeTimers();
    const expiresAt = Date.parse("2026-10-18T00:00:00.000Z");
    vi.setSystemTime(expiresAt - 1);
    const props = {
      initialSettings: { integrations: [{ ...integration, expiresAt: new Date(expiresAt).toISOString() }], mcpUrl: "https://base.test/api/agent/mcp" },
      initialAsOf: Date.now(),
      timeZone: "Asia/Seoul",
    };
    const container = document.createElement("div");
    container.innerHTML = renderToString(createElement(IntegrationSettings, props));
    document.body.appendChild(container);
    expect(container.querySelector('[data-slot="badge"]')).toHaveTextContent("읽기 전용");
    vi.setSystemTime(expiresAt + 1);
    const onRecoverableError = vi.fn();
    let root: ReturnType<typeof hydrateRoot> | undefined;
    try {
      await act(async () => { root = hydrateRoot(container, createElement(IntegrationSettings, props), { onRecoverableError }); });
      expect(onRecoverableError).not.toHaveBeenCalled();
      expect(container.querySelector('[data-slot="badge"]')).toHaveTextContent("읽기 전용");
      await act(async () => { await vi.advanceTimersByTimeAsync(0); });
      expect(container.querySelector('[data-slot="badge"]')).toHaveTextContent("만료됨");
      expect(onRecoverableError).not.toHaveBeenCalled();
    } finally {
      await act(async () => { root?.unmount(); });
      container.remove();
    }
  });
  it("keeps initial details without a client read and clears a visible token after revocation", async () => {
    const fetch = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
      if (init?.method === "POST") return Promise.resolve(Response.json({ integration, token: "one-time-secret-token" }));
      if (init?.method === "DELETE") return Promise.resolve(Response.json({ ok: true }));
      throw new Error("Initial details must not trigger a client read");
    });
    vi.stubGlobal("fetch", fetch);
    render(createElement(IntegrationSettings, {
      initialSettings: { integrations: [], mcpUrl: "https://base.test/api/agent/mcp" },
    }));
    expect(screen.getByText("https://base.test/api/agent/mcp")).toBeVisible();
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "읽기 전용 토큰 발급" }));
    expect(await screen.findByText("one-time-secret-token")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "내 Codex 토큰 폐기" }));
    await waitFor(() => expect(screen.getByText("폐기됨")).toBeVisible());
    expect(screen.queryByText("one-time-secret-token")).not.toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
