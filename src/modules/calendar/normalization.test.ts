import { describe, expect, it } from "vitest";

import { GoogleCalendarApiError } from "@/modules/calendar/errors";
import { normalizeGoogleEvent, toGoogleEventBody } from "@/modules/calendar/normalization";
import {
  buildEventsListQuery,
  isEtagConflict,
  isRetryableCalendarError,
  shouldResetExpiredSyncToken,
} from "@/modules/calendar/policy";

describe("calendar normalization and sync policy", () => {
  it("preserves all-day dates and recurring-instance identity", () => {
    const event = normalizeGoogleEvent(
      {
        id: "instance-1",
        status: "confirmed",
        recurringEventId: "series-1",
        originalStartTime: { date: "2026-07-14" },
        start: { date: "2026-07-14" },
        end: { date: "2026-07-15" },
      },
      "Asia/Seoul",
    );
    expect(event).toMatchObject({
      googleEventId: "instance-1",
      recurringEventId: "series-1",
      allDay: true,
      startDate: "2026-07-14",
      endDate: "2026-07-15",
      title: "(제목 없음)",
      startsAt: new Date("2026-07-13T15:00:00.000Z"),
    });
  });

  it("ignores cancelled tombstones without a local time range", () => {
    expect(normalizeGoogleEvent({ id: "gone", status: "cancelled" }, "Asia/Seoul")).toBeNull();
  });

  it("uses the event timezone when a timed value has no numeric offset", () => {
    const event = normalizeGoogleEvent(
      {
        id: "floating-time",
        start: { dateTime: "2026-07-14T09:00:00", timeZone: "Asia/Seoul" },
        end: { dateTime: "2026-07-14T10:00:00", timeZone: "Asia/Seoul" },
      },
      "UTC",
    );
    expect(event?.startsAt.toISOString()).toBe("2026-07-14T00:00:00.000Z");
  });

  it("keeps availability, RSVP, attendee and video-call semantics without raw payloads", () => {
    const event = normalizeGoogleEvent(
      {
        id: "meeting",
        start: { dateTime: "2026-07-14T09:00:00+09:00" },
        end: { dateTime: "2026-07-14T10:00:00+09:00" },
        transparency: "transparent",
        attendees: [
          {
            email: "me@example.com",
            displayName: "나",
            self: true,
            responseStatus: "declined",
          },
        ],
        conferenceData: {
          entryPoints: [
            { entryPointType: "video", uri: "https://meet.google.com/abc-defg-hij" },
          ],
        },
      },
      "Asia/Seoul",
    );

    expect(event).toMatchObject({
      transparency: "transparent",
      selfResponseStatus: "declined",
      hangoutLink: "https://meet.google.com/abc-defg-hij",
      attendees: [
        {
          email: "me@example.com",
          displayName: "나",
          self: true,
          organizer: false,
          responseStatus: "declined",
        },
      ],
    });
    expect(event).not.toHaveProperty("raw");
  });

  it("builds token-compatible incremental queries without time filters", () => {
    const query = buildEventsListQuery({ syncToken: "token", pageToken: "page" });
    expect(query.get("syncToken")).toBe("token");
    expect(query.get("showDeleted")).toBe("true");
    expect(query.has("timeMin")).toBe(false);
  });

  it("classifies 410, 412, rate limits and server failures", () => {
    expect(shouldResetExpiredSyncToken(new GoogleCalendarApiError(410, "gone"))).toBe(true);
    expect(isEtagConflict(new GoogleCalendarApiError(412, "conditionNotMet"))).toBe(true);
    expect(isRetryableCalendarError(new GoogleCalendarApiError(429, "rateLimitExceeded"))).toBe(true);
    expect(isRetryableCalendarError(new GoogleCalendarApiError(503, "backendError"))).toBe(true);
    expect(isRetryableCalendarError(new TypeError("fetch failed"))).toBe(true);
    expect(isRetryableCalendarError(new GoogleCalendarApiError(400, "badRequest"))).toBe(false);
    expect(shouldResetExpiredSyncToken(new Error("not google"))).toBe(false);
  });

  it("writes timed events with an explicit timezone", () => {
    expect(
      toGoogleEventBody({
        summary: "집중 작업",
        startsAt: "2026-07-14T09:00:00+09:00",
        endsAt: "2026-07-14T10:00:00+09:00",
        timeZone: "Asia/Seoul",
      }),
    ).toMatchObject({
      start: { dateTime: "2026-07-14T09:00:00+09:00", timeZone: "Asia/Seoul" },
    });
  });

  it("includes a stable Google ID so queued inserts can be retried safely", () => {
    expect(
      toGoogleEventBody({
        googleEventId: "018f0123456789abcdef0123456789ab",
        summary: "집중 작업",
        description: null,
        startsAt: "2026-07-14T09:00:00+09:00",
        endsAt: "2026-07-14T10:00:00+09:00",
      }),
    ).toMatchObject({
      id: "018f0123456789abcdef0123456789ab",
      description: null,
    });
  });

  it("writes all-day boundaries as dates", () => {
    expect(
      toGoogleEventBody({
        summary: "가족 여행",
        startsAt: "2026-07-14",
        endsAt: "2026-07-16",
        allDay: true,
      }),
    ).toMatchObject({ start: { date: "2026-07-14" }, end: { date: "2026-07-16" } });
  });

  it("keeps zoned all-day dates when the client sends UTC instants", () => {
    expect(
      toGoogleEventBody({
        summary: "가족 여행",
        startsAt: "2026-07-13T15:00:00.000Z",
        endsAt: "2026-07-15T15:00:00.000Z",
        allDay: true,
        timeZone: "Asia/Seoul",
      }),
    ).toMatchObject({ start: { date: "2026-07-14" }, end: { date: "2026-07-16" } });
  });
});
