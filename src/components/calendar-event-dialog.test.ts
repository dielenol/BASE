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

  it("uses the shared date and time pickers instead of native date controls", async () => {
    render(createElement(CalendarEventDialog, {
      calendars: [
        { id: "calendar-work", name: "회사 일정", kind: "visible", accessRole: "writer" },
      ],
      trigger: createElement("button", { type: "button" }, "일정 만들기"),
    }));

    fireEvent.click(screen.getByRole("button", { name: "일정 만들기" }));
    const dialog = await screen.findByRole("dialog");

    expect(within(dialog).getByRole("button", { name: "시작 날짜" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "시작 시간" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "종료 날짜" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "종료 시간" })).toBeInTheDocument();
    expect(dialog.querySelector('input[type="date"], input[type="datetime-local"]')).toBeNull();
  });
});

describe("CalendarEventDialog all-day ranges", () => {
  it("submits a one-day event with only its start date", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({}, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const event = {
      ...readOnlyMeeting,
      title: "건강검진",
      startsAt: "2026-07-23T15:00:00.000Z",
      endsAt: "2026-07-24T15:00:00.000Z",
      allDay: true,
      startDate: "2026-07-24",
      endDate: "2026-07-25",
      calendarAccessRole: "owner",
      editable: true,
    } satisfies CalendarDisplayEvent;
    render(createElement(CalendarEventDialog, {
      event,
      trigger: createElement("button", { type: "button" }, "건강검진 열기"),
    }));

    fireEvent.click(screen.getByRole("button", { name: "건강검진 열기" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("checkbox", { name: "종일 일정" })).toBeChecked();
    expect(within(dialog).getByRole("checkbox", { name: "여러 날 일정" })).not.toBeChecked();
    expect(within(dialog).getByRole("button", { name: "종일 일정 날짜" }))
      .toHaveTextContent("2026. 7. 24.");
    expect(within(dialog).queryByRole("button", { name: "종일 일정 마지막 날" }))
      .not.toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "변경 저장" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    const payload = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(payload).toMatchObject({
      allDay: true,
      startsAt: "2026-07-23T15:00:00.000Z",
      endsAt: "2026-07-24T15:00:00.000Z",
    });
  });

  it("keeps the inclusive last day at or after a changed start date", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({}, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const event = {
      ...readOnlyMeeting,
      title: "가족 여행",
      startsAt: "2026-07-23T15:00:00.000Z",
      endsAt: "2026-07-26T15:00:00.000Z",
      allDay: true,
      startDate: "2026-07-24",
      endDate: "2026-07-27",
      calendarAccessRole: "owner",
      editable: true,
    } satisfies CalendarDisplayEvent;
    render(createElement(CalendarEventDialog, {
      event,
      trigger: createElement("button", { type: "button" }, "가족 여행 열기"),
    }));

    fireEvent.click(screen.getByRole("button", { name: "가족 여행 열기" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("checkbox", { name: "여러 날 일정" })).toBeChecked();
    const lastDay = within(dialog).getByRole("button", { name: "종일 일정 마지막 날" });
    expect(lastDay).toHaveTextContent("2026. 7. 26.");

    fireEvent.click(within(dialog).getByRole("button", { name: "종일 일정 시작일" }));
    fireEvent.click(screen.getByRole("button", { name: "2026년 7월 28일 선택" }));
    expect(within(dialog).getByRole("button", { name: "종일 일정 마지막 날" }))
      .toHaveTextContent("2026. 7. 28.");
    fireEvent.click(within(dialog).getByRole("button", { name: "변경 저장" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    const payload = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(payload).toMatchObject({
      allDay: true,
      startsAt: "2026-07-27T15:00:00.000Z",
      endsAt: "2026-07-28T15:00:00.000Z",
    });
  });
});
