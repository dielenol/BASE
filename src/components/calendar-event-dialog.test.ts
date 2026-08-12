/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";

import { CalendarEventDialog } from "@/components/calendar-event-dialog";
import type { CalendarDisplayEvent } from "@/modules/calendar/types";

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    value: vi.fn(),
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

const readOnlyMeeting: CalendarDisplayEvent = {
  id: "event-1",
  googleEventId: "google-event-1",
  etag: "\"etag-1\"",
  title: "회사 주간 회의",
  description: null,
  location: null,
  startsAt: "2026-07-24T01:00:00.000Z",
  endsAt: "2026-07-24T02:00:00.000Z",
  allDay: false,
  startDate: null,
  endDate: null,
  timeZone: "Asia/Seoul",
  busy: true,
  transparency: "opaque",
  selfResponseStatus: "accepted",
  hangoutLink: "https://meet.google.com/abc-defg-hij",
  attendees: [
    {
      email: "organizer@example.com",
      displayName: "회의 주최자",
      self: false,
      organizer: true,
      responseStatus: "accepted",
    },
    {
      email: "me@example.com",
      displayName: "나",
      self: true,
      organizer: false,
      responseStatus: "accepted",
    },
    {
      email: "guest@example.com",
      displayName: null,
      self: false,
      organizer: false,
      responseStatus: "tentative",
    },
  ],
  syncState: "synced",
  htmlLink: "https://calendar.google.com/calendar/event?eid=example",
  calendarId: "calendar-1",
  calendarName: "회사",
  calendarKind: "visible",
  calendarColor: "#2563eb",
  calendarAccessRole: "reader",
  editable: false,
  timeBlockId: null,
  taskId: null,
  timeBlockSyncState: null,
  timeBlockSyncError: null,
};

describe("CalendarEventDialog attendance details", () => {
  it("shows read-only meeting details without edit controls", async () => {
    render(createElement(CalendarEventDialog, {
      event: readOnlyMeeting,
      trigger: createElement("button", { type: "button" }, "회의 열기"),
    }));

    fireEvent.click(screen.getByRole("button", { name: "회의 열기" }));
    const dialog = await screen.findByRole("dialog");

    expect(within(dialog).getByText("내 응답 · 참석")).toBeInTheDocument();
    expect(within(dialog).getByText("참석자 3명")).toBeInTheDocument();
    expect(within(dialog).getByText("회의 주최자")).toBeInTheDocument();
    expect(within(dialog).getByText("guest@example.com")).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: /Google Meet 참여/ }))
      .toHaveAttribute("href", "https://meet.google.com/abc-defg-hij");
    expect(within(dialog).queryByRole("button", { name: "변경 저장" }))
      .not.toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "삭제" }))
      .not.toBeInTheDocument();
  });
});

describe("CalendarEventDialog calendar selection", () => {
  it("searches writable calendars and submits the selected calendar id", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({}, { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(CalendarEventDialog, {
      calendars: [
        { id: "calendar-family", name: "가족", kind: "family", accessRole: "owner" },
        { id: "calendar-work", name: "회사 일정", kind: "visible", accessRole: "writer" },
      ],
      trigger: createElement("button", { type: "button" }, "일정 만들기"),
    }));

    fireEvent.click(screen.getByRole("button", { name: "일정 만들기" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("제목"), {
      target: { value: "분기 계획" },
    });
    fireEvent.click(within(dialog).getByRole("combobox", { name: "캘린더" }));
    fireEvent.change(screen.getByPlaceholderText("캘린더 검색"), {
      target: { value: "회사" },
    });
    fireEvent.click(screen.getByRole("option", { name: "회사 일정" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Google에 저장" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/calendar/events", expect.objectContaining({
      method: "POST",
    }));
    const payload = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(payload).toMatchObject({
      summary: "분기 계획",
      calendarId: "calendar-work",
    });
  });
});
