/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TodayAgent } from "./today-agent";
import { IntegrationSettings } from "./integration-settings";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const run = { id: "run-1", status: "queued", context: { timeZone: "Asia/Seoul", asOf: "2026-10-16T01:00:00Z", tasks: [] }, result: null };
const integration = { id: "integration-1", name: "내 Codex", scopes: ["read"], expiresAt: "2099-01-01", revokedAt: null };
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
    const interval = vi.spyOn(globalThis, "setInterval");
    const clear = vi.spyOn(globalThis, "clearInterval");
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ runs: [run], enabled: true })).mockImplementation(() => new Promise(() => {}));
    vi.stubGlobal("fetch", fetch);
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    const view = render(createElement(TodayAgent));
    await screen.findByRole("button", { name: "실행 취소" });
    const poll = interval.mock.results.at(-1)?.value;
    expect(poll).toBeDefined();
    const pollCallback = interval.mock.calls.at(-1)![0] as () => void;
    await act(async () => { pollCallback(); });
    expect(fetch).toHaveBeenCalledTimes(1);
    visibility.mockReturnValue("visible");
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(fetch).toHaveBeenCalledTimes(2);
    const signal = fetch.mock.calls[1][1].signal as AbortSignal;
    view.unmount();
    expect(signal.aborted).toBe(true);
    expect(clear).toHaveBeenCalledWith(poll);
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
});
