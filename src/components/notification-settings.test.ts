/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { NotificationSettings } from "@/components/notification-settings";

const { toast } = vi.hoisted(() => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

vi.mock("sonner", () => ({ toast }));

const settingsPayload = {
  preferences: {
    todayDigest: { enabled: true, localTime: "10:00" },
    timeBlockReminder: { enabled: true, leadMinutes: 10 },
  },
  diagnostics: {
    activeSubscriptions: 1,
    dispatchOwner: "worker",
    worker: {
      status: "healthy",
      mode: "active",
      lastScanAt: "2026-08-17T01:00:00.000Z",
      lastSuccessAt: "2026-08-17T01:00:00.000Z",
      lastErrorAt: null,
      lastErrorCode: null,
      sourceRevision: "revision",
    },
    jobs: { pending: 2, overdue: 0, dead: 1, partial: 0 },
    recentFailures: [{
      id: "11111111-1111-4111-8111-111111111111",
      kind: "time_block_reminder",
      status: "dead",
      scheduledAt: "2026-08-17T00:50:00.000Z",
      lastErrorCode: "PUSH_UNAVAILABLE",
    }],
  },
} as const;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("NotificationSettings", () => {
  it("shows preferences and worker delivery health", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(settingsPayload)));

    render(createElement(NotificationSettings, { timeZone: "Asia/Seoul" }));

    expect(await screen.findByText("알림 실행 상태")).toBeInTheDocument();
    expect(screen.getByText("브라우저 구독 1개 · 대기 2 · 지연 0 · 실패 1 · 부분 실패 0", { exact: false })).toBeInTheDocument();
    expect(screen.getByText("PUSH_UNAVAILABLE", { exact: false })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "테스트 발송" })).toBeEnabled();
  });

  it("does not present a shadow worker as active delivery", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({
      ...settingsPayload,
      diagnostics: {
        ...settingsPayload.diagnostics,
        worker: { ...settingsPayload.diagnostics.worker, mode: "shadow" },
      },
    })));

    render(createElement(NotificationSettings, { timeZone: "Asia/Seoul" }));

    expect(await screen.findByText("Shadow")).toBeInTheDocument();
  });

  it("persists each notification kind independently", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/api/v1/notifications/preferences") && init?.method === "PUT") {
        return Response.json({ preference: { kind: "today_digest", enabled: false } });
      }
      return Response.json(settingsPayload);
    });
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(NotificationSettings, { timeZone: "Asia/Seoul" }));

    fireEvent.click(await screen.findByRole("switch", { name: "Today 요약 사용" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/notifications/preferences",
      expect.objectContaining({
        method: "PUT",
        body: JSON.stringify({ kind: "today_digest", enabled: false, localTime: "10:00" }),
      }),
    ));
    expect(toast.success).toHaveBeenCalledWith("Today 요약을 껐습니다.");
  });

  it("queues test deliveries and retries failed jobs", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/api/v1/notifications/test") && init?.method === "POST") {
        return Response.json({ jobId: "test-job" }, { status: 202 });
      }
      if (url.includes("/api/v1/notifications/jobs/") && init?.method === "POST") {
        return Response.json({ job: { id: "retry-job" } }, { status: 202 });
      }
      return Response.json(settingsPayload);
    });
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(NotificationSettings, { timeZone: "Asia/Seoul" }));

    fireEvent.click(await screen.findByRole("button", { name: "테스트 발송" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("테스트 알림을 예약했습니다."));

    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/notifications/jobs/11111111-1111-4111-8111-111111111111/retry",
      expect.objectContaining({ method: "POST" }),
    ));
  });
});
