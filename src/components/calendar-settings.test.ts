/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement, type ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CalendarSettings } from "@/components/calendar-settings";

const { refresh, toast } = vi.hoisted(() => ({
  refresh: vi.fn(),
  toast: { error: vi.fn(), success: vi.fn() },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

vi.mock("sonner", () => ({ toast }));

type CalendarSetting = ComponentProps<typeof CalendarSettings>["calendars"][number];

const calendar: CalendarSetting = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Life OS",
  kind: "life_os" as const,
  accessRole: "owner",
  color: "#7c3aed",
  isSelected: true,
  syncState: "synced",
  syncError: null,
  lastSyncedAt: new Date("2026-08-08T00:00:00.000Z"),
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("CalendarSettings Google authorization recovery", () => {
  it("blocks repeated refresh and sync attempts until authorization is restored", () => {
    renderSettings({ needsReauthorization: true });

    expect(screen.getByText("Google Calendar 권한을 다시 연결해주세요")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "목록 새로고침" })).toBeDisabled();
    expect(screen.getByRole("switch", { name: "Life OS 표시" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Life OS 지금 동기화" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Google 권한 다시 연결" })).toBeEnabled();
  });

  it("keeps global actions available for a calendar-specific permission loss", () => {
    renderSettings({
      needsReauthorization: false,
      calendarOverride: {
        syncState: "failed",
        syncError: "Google Calendar request failed (404): notFound",
      },
    });

    expect(screen.getByRole("button", { name: "목록 새로고침" })).toBeEnabled();
    expect(screen.getByRole("switch", { name: "Life OS 표시" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Life OS 지금 동기화" })).toBeEnabled();
  });

  it("refreshes server state when an in-flight request detects expired authorization", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({
      error: "GOOGLE_REAUTH_REQUIRED",
      message: "Google Calendar 권한이 만료되었습니다. Google 권한을 다시 연결해주세요.",
    }, { status: 409 })));
    renderSettings({ needsReauthorization: false });

    fireEvent.click(screen.getByRole("button", { name: "목록 새로고침" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(
      "Google Calendar 권한이 만료되었습니다. Google 권한을 다시 연결해주세요.",
    ));
    expect(refresh).toHaveBeenCalledOnce();
  });
});

function renderSettings({
  needsReauthorization,
  calendarOverride = {},
}: {
  needsReauthorization: boolean;
  calendarOverride?: Partial<CalendarSetting>;
}) {
  return render(createElement(CalendarSettings, {
    calendars: [{ ...calendar, ...calendarOverride }],
    googleConnected: true,
    needsReauthorization,
    failedMutationCount: 0,
    connectionAction: createElement("button", { type: "button" }, "Google 권한 다시 연결"),
  }));
}
