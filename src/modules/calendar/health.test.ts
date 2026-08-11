import { describe, expect, it } from "vitest";

import {
  buildCalendarHealth,
  needsGoogleCalendarReauthorization,
} from "@/modules/calendar/health";

const calendar = {
  kind: "life_os",
  accessRole: "owner",
  isSelected: true,
  syncState: "synced",
  syncError: null,
  permissionLostAt: null,
  lastSyncedAt: new Date("2026-08-05T09:00:00.000Z"),
};

describe("calendar health", () => {
  it("does not describe a disconnected calendar as an empty schedule", () => {
    expect(buildCalendarHealth({
      googleConnected: false,
      failedMutationCount: 0,
      calendars: [],
    })).toMatchObject({
      status: "disconnected",
      connected: false,
      canReadEvents: false,
      canScheduleTasks: false,
    });
  });

  it("allows task placement only with a selected writable Life OS calendar", () => {
    expect(buildCalendarHealth({
      googleConnected: true,
      failedMutationCount: 0,
      calendars: [calendar],
    })).toMatchObject({
      status: "healthy",
      connected: true,
      canReadEvents: true,
      canScheduleTasks: true,
      lastSyncedAt: "2026-08-05T09:00:00.000Z",
    });
  });

  it("surfaces lost permission before sync errors", () => {
    expect(buildCalendarHealth({
      googleConnected: true,
      failedMutationCount: 1,
      calendars: [{ ...calendar, permissionLostAt: new Date() }],
    }).status).toBe("permission_lost");
  });

  it("treats legacy invalid_grant errors as lost Google authorization", () => {
    expect(buildCalendarHealth({
      googleConnected: true,
      failedMutationCount: 0,
      calendars: [{
        ...calendar,
        syncState: "pending",
        syncError: "Google token refresh failed: invalid_grant",
      }],
    })).toMatchObject({
      status: "permission_lost",
      canReadEvents: false,
      canScheduleTasks: false,
      title: "Calendar 권한을 다시 연결해주세요",
    });
  });

  it("keeps calendar-specific permission loss separate from global reauthorization", () => {
    expect(needsGoogleCalendarReauthorization({
      syncError: "Google Calendar request failed (404): notFound",
    })).toBe(false);
    expect(needsGoogleCalendarReauthorization({
      syncError: "Google token refresh failed: invalid_grant",
    })).toBe(true);
  });

  it("marks selected calendars as stale when synchronization failed", () => {
    expect(buildCalendarHealth({
      googleConnected: true,
      failedMutationCount: 1,
      calendars: [calendar],
    })).toMatchObject({
      status: "sync_error",
      canReadEvents: true,
      canScheduleTasks: true,
    });
  });

  it("does not claim events are readable before a calendar is selected", () => {
    expect(buildCalendarHealth({
      googleConnected: true,
      failedMutationCount: 0,
      calendars: [{ ...calendar, isSelected: false }],
    })).toMatchObject({
      status: "not_configured",
      canReadEvents: false,
      canScheduleTasks: false,
      title: "표시할 캘린더를 선택해주세요",
    });
  });

  it("keeps readable calendars visible while blocking placement without a writable Life OS calendar", () => {
    expect(buildCalendarHealth({
      googleConnected: true,
      failedMutationCount: 0,
      calendars: [{ ...calendar, kind: "family" }],
    })).toMatchObject({
      status: "not_configured",
      connected: true,
      canReadEvents: true,
      canScheduleTasks: false,
      title: "작업 배치 캘린더를 선택해주세요",
    });
    expect(buildCalendarHealth({
      googleConnected: true,
      failedMutationCount: 0,
      calendars: [{ ...calendar, accessRole: "reader" }],
    }).canScheduleTasks).toBe(false);
  });

  it("ignores an unselected calendar permission loss", () => {
    expect(buildCalendarHealth({
      googleConnected: true,
      failedMutationCount: 0,
      calendars: [
        calendar,
        { ...calendar, kind: "family", isSelected: false, permissionLostAt: new Date() },
      ],
    }).status).toBe("healthy");
  });
});
