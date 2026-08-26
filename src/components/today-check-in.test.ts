/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { TodayCheckIn } from "@/components/today-check-in";

const { replace, toast } = vi.hoisted(() => ({
  replace: vi.fn(),
  toast: { error: vi.fn(), success: vi.fn() },
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("sonner", () => ({ toast }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("TodayCheckIn", () => {
  it("marks today as acknowledged from the explicit control", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({
      acknowledgement: {
        localDate: "2026-08-24",
        acknowledgedAt: "2026-08-24T03:30:00.000Z",
      },
    }));
    vi.stubGlobal("fetch", fetchMock);

    render(createElement(TodayCheckIn, {
      initialAcknowledgedAt: null,
      timeZone: "Asia/Seoul",
    }));
    fireEvent.click(screen.getByRole("button", { name: "오늘 확인 완료" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/notifications/today/acknowledge",
      expect.objectContaining({ method: "POST", body: "{}" }),
    ));
    expect(await screen.findByText(/^확인 완료 ·/)).toBeInTheDocument();
    expect(toast.success).toHaveBeenCalledWith("오늘 확인을 완료했습니다.");
  });

  it("acknowledges a linked notification and removes its query after success", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({
      acknowledgement: {
        localDate: "2026-08-24",
        acknowledgedAt: "2026-08-24T03:30:00.000Z",
      },
    }));
    vi.stubGlobal("fetch", fetchMock);

    render(createElement(TodayCheckIn, {
      initialAcknowledgedAt: null,
      notificationJobId: "11111111-1111-4111-8111-111111111111",
      timeZone: "Asia/Seoul",
    }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/notifications/today/acknowledge",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          notificationJobId: "11111111-1111-4111-8111-111111111111",
        }),
      }),
    ));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/today"));
  });

  it("keeps the notification query when acknowledgement fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(
      { error: { message: "알림 작업을 찾을 수 없습니다." } },
      { status: 404 },
    )));

    render(createElement(TodayCheckIn, {
      initialAcknowledgedAt: null,
      notificationJobId: "11111111-1111-4111-8111-111111111111",
      timeZone: "Asia/Seoul",
    }));

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(replace).not.toHaveBeenCalled();
  });

  it("clears today's acknowledgement", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({
      acknowledgement: null,
      localDate: "2026-08-24",
    }));
    vi.stubGlobal("fetch", fetchMock);

    render(createElement(TodayCheckIn, {
      initialAcknowledgedAt: "2026-08-24T03:30:00.000Z",
      timeZone: "Asia/Seoul",
    }));
    fireEvent.click(screen.getByRole("button", { name: "확인 취소" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/notifications/today/acknowledge",
      expect.objectContaining({ method: "DELETE" }),
    ));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "오늘 확인 완료" })).toBeEnabled();
    });
  });
});
