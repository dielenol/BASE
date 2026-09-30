/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { NotificationSettings, type NotificationSettingsResponse } from "@/components/notification-settings";

const { toast } = vi.hoisted(() => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

vi.mock("sonner", () => ({ toast }));

const settingsPayload = {
  preferences: {
    todayDigest: {
      enabled: true,
      localTime: "10:00",
      todayLocalDate: "2026-08-17",
      todayAcknowledgedAt: null,
      schedules: [
        {
          id: "11111111-1111-4111-8111-111111111111",
          localTime: "10:00",
          enabled: true,
          onlyIfUnacknowledged: false,
          latestJob: {
            id: "33333333-3333-4333-8333-333333333333",
            status: "pending",
            scheduledAt: "2026-08-18T01:00:00.000Z",
            completedAt: null,
            lastErrorCode: null,
          },
        },
        {
          id: "22222222-2222-4222-8222-222222222222",
          localTime: "18:00",
          enabled: true,
          onlyIfUnacknowledged: true,
          latestJob: null,
        },
      ],
    },
    timeBlockReminder: { enabled: true, leadMinutes: 10 },
    taskDue: { enabled: false, localTime: "09:00" },
    projectReview: { enabled: false, localTime: "10:00" },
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
} satisfies NotificationSettingsResponse;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("NotificationSettings", () => {
  it("renders complete server-provided settings before client effects or preference fetches", () => {
    const initialSettings = {
      ...settingsPayload,
      preferences: {
        ...settingsPayload.preferences,
        taskDue: { enabled: false, localTime: "11:20" },
        projectReview: { enabled: false, localTime: "16:35" },
      },
    };
    const html = renderToString(createElement(NotificationSettings, {
      timeZone: "Asia/Seoul", initialSettings,
    }));
    expect(html).toContain("Today 요약");
    expect(html).toContain("알림 실행 상태");
    expect(html).not.toContain("알림 설정을 확인하고 있습니다.");
    expect(html).toContain('value="11:20"');
    expect(html).toContain('value="16:35"');

    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(NotificationSettings, { timeZone: "Asia/Seoul", initialSettings }));
    expect(screen.getByRole("button", { name: "작업 마감 알림 시각" })).toHaveTextContent("11:20");
    expect(screen.getByRole("button", { name: "프로젝트 검토 알림 시각" })).toHaveTextContent("4:35");
    expect(screen.getByRole("button", { name: "10:00 시각 저장" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "작업 마감 알림 시각 저장" })).toBeDisabled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refreshes server-provided settings and still reloads after updates", async () => {
    const updated = {
      ...settingsPayload,
      preferences: { ...settingsPayload.preferences, taskDue: { enabled: true, localTime: "12:15" } },
    };
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) =>
      Response.json(init?.method === "PUT" ? { preference: {} } : updated),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(NotificationSettings, { timeZone: "Asia/Seoul", initialSettings: settingsPayload }));
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "새로고침" }));
    await waitFor(() => expect(screen.getByRole("switch", { name: "작업 마감 알림 사용" })).toBeChecked());
    expect(screen.getByRole("button", { name: "작업 마감 알림 시각" })).toHaveTextContent("12:15");
    fireEvent.click(screen.getByRole("switch", { name: "작업 마감 알림 사용" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/v1/notifications/preferences", expect.objectContaining({
      method: "PUT", body: JSON.stringify({ kind: "task_due", enabled: false, localTime: "12:15" }),
    }));
  });

  it("preserves editable drafts when unrelated refreshed server props arrive", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { rerender } = render(createElement(NotificationSettings, { timeZone: "Asia/Seoul", initialSettings: settingsPayload }));
    selectTime("작업 마감 알림 시각", "11:20");
    selectTime("10:00 Today 요약 시각", "11:25");
    rerender(createElement(NotificationSettings, {
      timeZone: "Asia/Seoul",
      initialSettings: {
        ...settingsPayload,
        preferences: {
          ...settingsPayload.preferences,
          taskDue: { enabled: true, localTime: "12:00" },
          todayDigest: {
            ...settingsPayload.preferences.todayDigest,
            schedules: [{ ...settingsPayload.preferences.todayDigest.schedules[0], localTime: "12:30" }],
          },
        },
      },
    }));
    expect(screen.getByRole("button", { name: "작업 마감 알림 시각" })).toHaveTextContent("11:20");
    expect(screen.getByRole("button", { name: "10:00 Today 요약 시각" })).toHaveTextContent("11:25");
    expect(screen.getByRole("button", { name: "10:00 시각 저장" })).toBeEnabled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows preferences and worker delivery health", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(settingsPayload)));

    render(createElement(NotificationSettings, { timeZone: "Asia/Seoul" }));

    expect(await screen.findByText("알림 실행 상태")).toBeInTheDocument();
    expect(screen.getByText("브라우저 구독 1개 · 대기 2 · 지연 0 · 실패 1 · 부분 실패 0", { exact: false })).toBeInTheDocument();
    expect(screen.getByText("PUSH_UNAVAILABLE", { exact: false })).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "18:00 알림 사용" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "18:00 오늘 확인 후 건너뛰기" })).toBeChecked();
    expect(screen.getByText("예약 대기", { exact: false })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "테스트 발송" })).toBeEnabled();
    expect(screen.getByRole("switch", { name: "작업 마감 알림 사용" })).not.toBeChecked();
    expect(screen.getByRole("switch", { name: "프로젝트 검토 알림 사용" })).not.toBeChecked();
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

  it("enables work reminders independently and saves a five-minute local time", async () => {
    const fetchMock = vi.fn(async () => Response.json(settingsPayload));
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(NotificationSettings, { timeZone: "Asia/Seoul" }));
    fireEvent.click(await screen.findByRole("switch", { name: "작업 마감 알림 사용" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/v1/notifications/preferences", expect.objectContaining({
      method: "PUT", body: JSON.stringify({ kind: "task_due", enabled: true, localTime: "09:00" }),
    })));
    await waitFor(() => expect(screen.getByRole("button", { name: "프로젝트 검토 알림 시각" })).toBeEnabled());
    selectTime("프로젝트 검토 알림 시각", "14:05");
    fireEvent.click(screen.getByRole("button", { name: "프로젝트 검토 알림 시각 저장" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/v1/notifications/preferences", expect.objectContaining({
      method: "PUT", body: JSON.stringify({ kind: "project_review", enabled: false, localTime: "14:05" }),
    })));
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

  it("adds, edits, toggles, and deletes digest schedules", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/api/v1/notifications/digest-schedules") && init?.method) {
        return Response.json({ schedule: {} });
      }
      return Response.json(settingsPayload);
    });
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(NotificationSettings, { timeZone: "Asia/Seoul" }));

    await screen.findByRole("button", { name: "추가할 Today 요약 시각" });
    selectTime("추가할 Today 요약 시각", "14:05");
    fireEvent.click(screen.getByRole("button", { name: "시각 추가" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/notifications/digest-schedules",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          localTime: "14:05",
          enabled: true,
          onlyIfUnacknowledged: true,
        }),
      }),
    ));

    selectTime("10:00 Today 요약 시각", "10:05");
    fireEvent.click(screen.getByRole("button", { name: "10:00 시각 저장" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/notifications/digest-schedules/11111111-1111-4111-8111-111111111111",
      expect.objectContaining({
        method: "PUT",
        body: JSON.stringify({
          localTime: "10:05",
          enabled: true,
          onlyIfUnacknowledged: false,
        }),
      }),
    ));

    fireEvent.click(screen.getByRole("checkbox", { name: "18:00 오늘 확인 후 건너뛰기" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/notifications/digest-schedules/22222222-2222-4222-8222-222222222222",
      expect.objectContaining({
        method: "PUT",
        body: JSON.stringify({
          localTime: "18:00",
          enabled: true,
          onlyIfUnacknowledged: false,
        }),
      }),
    ));

    fireEvent.click(screen.getByRole("button", { name: "18:00 알림 삭제" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/notifications/digest-schedules/22222222-2222-4222-8222-222222222222",
      expect.objectContaining({ method: "DELETE" }),
    ));
  }, 10_000);

  it("controls today's acknowledgement from settings", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith("/api/v1/notifications/today/acknowledge")) {
        return Response.json({
          acknowledgement: {
            localDate: "2026-08-17",
            acknowledgedAt: "2026-08-17T02:00:00.000Z",
          },
        });
      }
      return Response.json(settingsPayload);
    });
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(NotificationSettings, { timeZone: "Asia/Seoul" }));

    fireEvent.click(await screen.findByRole("button", { name: "오늘 확인 완료" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/notifications/today/acknowledge",
      expect.objectContaining({ method: "POST", body: "{}" }),
    ));
  });
});

function selectTime(ariaLabel: string, value: string) {
  const hour = Number(value.slice(0, 2));
  const hourLabel = `${hour < 12 ? "오전" : "오후"} ${hour % 12 || 12}시`;
  const minuteLabel = `${value.slice(3, 5)}분`;

  fireEvent.click(screen.getByRole("button", { name: ariaLabel }));
  fireEvent.click(screen.getByRole("combobox", { name: `${ariaLabel} 시` }));
  fireEvent.click(screen.getByRole("option", { name: hourLabel }));
  fireEvent.click(screen.getByRole("combobox", { name: `${ariaLabel} 분` }));
  fireEvent.click(screen.getByRole("option", { name: minuteLabel }));
  fireEvent.click(screen.getByRole("button", { name: `${ariaLabel} 적용` }));
}
