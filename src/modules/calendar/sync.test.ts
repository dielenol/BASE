import { addMinutes } from "date-fns";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { externalCalendars } from "@/db/schema";
import { GoogleCalendarApiError } from "@/modules/calendar/errors";
import { syncCalendar } from "@/modules/calendar/sync";

const { db, remoteRequest, withLease } = vi.hoisted(() => ({
  db: { select: vi.fn(), update: vi.fn(), transaction: vi.fn() },
  remoteRequest: vi.fn(),
  withLease: vi.fn(),
}));
vi.mock("@/db/client", () => ({ getDb: () => db }));
vi.mock("@/modules/calendar/google-client", () => ({
  googleCalendarRequest: remoteRequest,
  calendarPath: (id: string, suffix = "") => `/calendars/${id}${suffix}`,
}));
vi.mock("@/modules/calendar/operation-lease", () => ({ withCalendarOperationLease: withLease }));

type Calendar = typeof externalCalendars.$inferSelect;
const now = new Date("2026-10-28T02:00:00Z");
let calendar: Calendar;
let lockedCalendar: Calendar;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  calendar = {
    id: "calendar", userId: "user", googleCalendarId: "remote", syncToken: null,
    syncState: "synced", syncError: null, lastSyncedAt: addMinutes(now, -60),
    permissionLostAt: null, updatedAt: addMinutes(now, -60),
    operationLeaseToken: "lease", operationLeaseUntil: addMinutes(now, 15),
  } as Calendar;
  lockedCalendar = calendar;
  db.select.mockReturnValue({ from: () => ({ where: () => ({ limit: async () => [calendar] }) }) });
  db.update.mockReturnValue({ set: (values: Partial<Calendar>) => ({
    where: async () => { Object.assign(lockedCalendar, values); },
  }) });
  db.transaction.mockResolvedValue(undefined);
  withLease.mockImplementation(async (_calendar, operation) => ({ acquired: true, value: await operation(lockedCalendar) }));
  remoteRequest.mockResolvedValue({ items: [], nextSyncToken: "next" });
});
afterEach(() => { vi.useRealTimers(); vi.resetAllMocks(); });

const automatic = () => syncCalendar("user", "calendar", false, { staleBefore: addMinutes(now, -15) });

describe("automatic calendar sync", () => {
  it("uses persisted failure state to avoid retrying on the next request", async () => {
    remoteRequest.mockRejectedValue(new GoogleCalendarApiError(503, "backendError"));
    await expect(automatic()).rejects.toThrow("backendError");
    await expect(automatic()).resolves.toEqual({ calendarId: "calendar", skipped: true, reason: "retry_cooldown" });
    expect(remoteRequest).toHaveBeenCalledTimes(1);
    expect(withLease).toHaveBeenCalledTimes(1);
    expect(calendar.lastSyncedAt).toEqual(addMinutes(now, -60));
    expect(calendar.updatedAt).toEqual(now);
  });

  it("honors webhook failure cooldown without suppressing a new change after a recent success", async () => {
    calendar.lastSyncedAt = now;
    remoteRequest.mockRejectedValue(new GoogleCalendarApiError(503, "backendError"));
    const webhook = () => syncCalendar("user", "calendar", false, { automatic: true });
    await expect(webhook()).rejects.toThrow("backendError");
    for (let i = 0; i < 10; i++) await expect(webhook()).resolves.toMatchObject({ skipped: true, reason: "retry_cooldown" });
    expect(remoteRequest).toHaveBeenCalledTimes(1);
    expect(withLease).toHaveBeenCalledTimes(1);
    calendar.permissionLostAt = now;
    await expect(webhook()).resolves.toMatchObject({ skipped: true, reason: "permission_lost" });
  });

  it("permits automatic retries when the durable cooldown expires", async () => {
    calendar.syncError = "temporary failure";
    calendar.updatedAt = addMinutes(now, -15);
    await expect(automatic()).resolves.toMatchObject({ mode: "full" });
    expect(remoteRequest).toHaveBeenCalledTimes(1);
  });

  it("keeps permission failures paused even after the transient cooldown expires", async () => {
    calendar.permissionLostAt = addMinutes(now, -60);
    await expect(automatic()).resolves.toMatchObject({ skipped: true, reason: "permission_lost" });
    expect(withLease).not.toHaveBeenCalled();
    expect(remoteRequest).not.toHaveBeenCalled();
  });

  it("allows manual recovery during cooldown and after lost permissions", async () => {
    calendar.syncError = "permission lost";
    calendar.permissionLostAt = now;
    calendar.updatedAt = now;
    await expect(syncCalendar("user", "calendar")).resolves.toMatchObject({ mode: "full" });
    expect(remoteRequest).toHaveBeenCalledTimes(1);
  });

  it.each(["retry_cooldown", "fresh", "permission_lost"] as const)("rechecks %s on the current row returned by the lease", async (reason) => {
    lockedCalendar = {
      ...calendar,
      ...(reason === "retry_cooldown" ? { syncError: "failed elsewhere", updatedAt: now }
        : reason === "fresh" ? { lastSyncedAt: now } : { permissionLostAt: now }),
    };
    await expect(automatic()).resolves.toEqual({ calendarId: "calendar", skipped: true, reason });
    expect(withLease).toHaveBeenCalledTimes(1);
    expect(remoteRequest).not.toHaveBeenCalled();
  });
});
