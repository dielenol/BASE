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

describe("CalendarEventDialog timed ranges", () => {
  afterEach(() => vi.restoreAllMocks());

  const editableMeeting: CalendarDisplayEvent = {
    ...readOnlyMeeting,
    startsAt: "2026-11-21T01:00:00.000Z",
    endsAt: "2026-11-21T02:00:00.000Z",
    calendarAccessRole: "owner",
    editable: true,
  };

  it("moves a new event's end after its selected start date and time", async () => {
    vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-11-20T01:00:00.000Z"));
    const fetchMock = vi.fn().mockResolvedValue(Response.json({}, { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(CalendarEventDialog, {
      calendars: [{ id: "calendar-family", name: "가족", kind: "family", accessRole: "owner" }],
    }));

    fireEvent.click(screen.getByRole("button", { name: "일정" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("제목"), { target: { value: "저녁 약속" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "시작 날짜" }));
    fireEvent.click(screen.getByRole("button", { name: "2026년 11월 21일 선택" }));
    expect(within(dialog).getByRole("button", { name: "종료 날짜" })).toHaveTextContent("2026. 11. 21.");
    selectTime("시작 시간", "19:00");
    expect(within(dialog).getByRole("button", { name: "종료 시간" })).toHaveTextContent("오후 8:00");
    fireEvent.click(within(dialog).getByRole("button", { name: "종료 날짜" }));
    expect(screen.getByRole("button", { name: "2026년 11월 20일 선택" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "2026년 11월 21일 선택" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Google에 저장" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toMatchObject({
      summary: "저녁 약속",
      allDay: false,
      startsAt: "2026-11-21T10:00:00.000Z",
      endsAt: "2026-11-21T11:00:00.000Z",
    });
  }, 10_000);

  it.each([
    { time: "11:00", endDate: "2026. 11. 21.", endTime: "오후 12:00", startsAt: "2026-11-21T02:00:00.000Z", endsAt: "2026-11-21T03:00:00.000Z" },
    { time: "23:30", endDate: "2026. 11. 22.", endTime: "오전 12:30", startsAt: "2026-11-21T14:30:00.000Z", endsAt: "2026-11-21T15:30:00.000Z" },
  ])("keeps an edited event valid when its start becomes $time", async ({ time, endDate, endTime, startsAt, endsAt }) => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({}, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(CalendarEventDialog, {
      event: editableMeeting,
      trigger: createElement("button", { type: "button" }, "회의 열기"),
    }));
    fireEvent.click(screen.getByRole("button", { name: "회의 열기" }));
    const dialog = await screen.findByRole("dialog");

    selectTime("시작 시간", time);
    expect(within(dialog).getByRole("button", { name: "종료 날짜" })).toHaveTextContent(endDate);
    expect(within(dialog).getByRole("button", { name: "종료 시간" })).toHaveTextContent(endTime);
    fireEvent.click(within(dialog).getByRole("button", { name: "변경 저장" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toMatchObject({ startsAt, endsAt });
  });

  it("keeps the submitted end after the start when daylight saving time repeats an hour", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({}, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(CalendarEventDialog, {
      event: {
        ...editableMeeting,
        timeZone: "America/New_York",
        startsAt: "2026-11-01T04:30:00.000Z",
        endsAt: "2026-11-01T05:00:00.000Z",
      },
      trigger: createElement("button", { type: "button" }, "회의 열기"),
    }));
    fireEvent.click(screen.getByRole("button", { name: "회의 열기" }));
    const dialog = await screen.findByRole("dialog");

    selectTime("시작 시간", "01:30");
    expect(within(dialog).getByRole("button", { name: "종료 시간" })).toHaveTextContent("오전 2:30");
    fireEvent.click(within(dialog).getByRole("button", { name: "변경 저장" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toMatchObject({
      startsAt: "2026-11-01T05:30:00.000Z",
      endsAt: "2026-11-01T07:30:00.000Z",
      timeZone: "America/New_York",
    });
  });

  it("preserves a manually chosen later end when the start changes", async () => {
    render(createElement(CalendarEventDialog, {
      event: editableMeeting,
      trigger: createElement("button", { type: "button" }, "회의 열기"),
    }));
    fireEvent.click(screen.getByRole("button", { name: "회의 열기" }));
    const dialog = await screen.findByRole("dialog");

    selectTime("종료 시간", "21:45");
    selectTime("시작 시간", "19:00");
    expect(within(dialog).getByRole("button", { name: "종료 시간" })).toHaveTextContent("오후 9:45");
    fireEvent.click(within(dialog).getByRole("button", { name: "시작 날짜" }));
    fireEvent.click(screen.getByRole("button", { name: "2026년 11월 20일 선택" }));
    expect(within(dialog).getByRole("button", { name: "종료 날짜" })).toHaveTextContent("2026. 11. 21.");
    expect(within(dialog).getByRole("button", { name: "종료 시간" })).toHaveTextContent("오후 9:45");

    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    fireEvent.click(screen.getByRole("button", { name: "회의 열기" }));
    const reopened = await screen.findByRole("dialog");
    expect(within(reopened).getByRole("button", { name: "시작 날짜" })).toHaveTextContent("2026. 11. 21.");
    expect(within(reopened).getByRole("button", { name: "시작 시간" })).toHaveTextContent("오전 10:00");
    expect(within(reopened).getByRole("button", { name: "종료 시간" })).toHaveTextContent("오전 11:00");
  }, 10_000);
});

function selectTime(ariaLabel: string, value: string) {
  const hour = Number(value.slice(0, 2));
  const hourLabel = `${hour < 12 ? "오전" : "오후"} ${hour % 12 || 12}시`;
  fireEvent.click(screen.getByRole("button", { name: ariaLabel }));
  fireEvent.click(screen.getByRole("combobox", { name: `${ariaLabel} 시` }));
  fireEvent.click(screen.getByRole("option", { name: hourLabel }));
  fireEvent.click(screen.getByRole("combobox", { name: `${ariaLabel} 분` }));
  fireEvent.click(screen.getByRole("option", { name: `${value.slice(3, 5)}분` }));
  fireEvent.click(screen.getByRole("button", { name: `${ariaLabel} 적용` }));
}
