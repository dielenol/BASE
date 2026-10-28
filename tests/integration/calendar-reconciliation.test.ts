import { randomUUID } from "node:crypto";

import { addMinutes } from "date-fns";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

import { getDb, getPool } from "@/db/client";
import { externalCalendars, users } from "@/db/schema";
import { GOOGLE_REAUTH_REQUIRED_MESSAGE } from "@/modules/auth/errors";
import { GoogleCalendarApiError } from "@/modules/calendar/errors";
import * as leases from "@/modules/calendar/operation-lease";
import { restoreGoogleCalendarAuthorization } from "@/modules/calendar/repository";
import { reconcileStaleCalendars, syncCalendar } from "@/modules/calendar/sync";

const { remoteRequest } = vi.hoisted(() => ({ remoteRequest: vi.fn() }));
vi.mock("@/modules/calendar/google-client", () => ({
  googleCalendarRequest: remoteRequest,
  calendarPath: (calendarId: string, suffix = "") => `/calendars/${calendarId}${suffix}`,
}));

const userIds: string[] = [];
afterEach(() => { vi.restoreAllMocks(); remoteRequest.mockReset(); });
afterAll(async () => {
  for (const id of userIds) await getDb().delete(users).where(eq(users.id, id));
  await getPool().end();
});

async function fixture() {
  const [user] = await getDb().insert(users)
    .values({ email: `calendar-reconciliation-${randomUUID()}@life-os.local` }).returning();
  userIds.push(user.id);
  const [calendar] = await getDb().insert(externalCalendars).values({
    userId: user.id,
    googleCalendarId: randomUUID(),
    name: "Reconciliation",
    accessRole: "owner",
    lastSyncedAt: addMinutes(new Date(), -60),
    syncState: "synced",
  }).returning();
  return { userId: user.id, calendar };
}

describe("automatic calendar reconciliation retry boundaries", () => {
  it("persists a failure cooldown across subsequent requests, including staleMinutes=0", async () => {
    const f = await fixture();
    remoteRequest.mockRejectedValue(new GoogleCalendarApiError(503, "backendError"));

    expect(await reconcileStaleCalendars(f.userId)).toEqual([{ calendarId: f.calendar.id, error: true }]);
    expect(await reconcileStaleCalendars(f.userId)).toEqual([]);
    expect(await reconcileStaleCalendars(f.userId, 0)).toEqual([]);
    expect(remoteRequest).toHaveBeenCalledTimes(1);
    const [calendar] = await getDb().select().from(externalCalendars).where(eq(externalCalendars.id, f.calendar.id));
    expect(calendar.lastSyncedAt).toEqual(f.calendar.lastSyncedAt);
    expect(calendar.syncError).toContain("backendError");
    expect(calendar.operationLeaseToken).toBeNull();
  });

  it("retries after the cooldown and clears failure state on success", async () => {
    const f = await fixture();
    await getDb().update(externalCalendars).set({
      syncState: "pending", syncError: "temporary failure", updatedAt: addMinutes(new Date(), -16),
    }).where(eq(externalCalendars.id, f.calendar.id));
    remoteRequest.mockResolvedValue({ items: [], nextSyncToken: "recovered" });

    expect(await reconcileStaleCalendars(f.userId)).toEqual([
      { calendarId: f.calendar.id, mode: "full", upserted: 0, deleted: 0 },
    ]);
    const [calendar] = await getDb().select().from(externalCalendars).where(eq(externalCalendars.id, f.calendar.id));
    expect(calendar.syncError).toBeNull();
    expect(calendar.syncState).toBe("synced");
    expect(calendar.lastSyncedAt!.getTime()).toBeGreaterThan(f.calendar.lastSyncedAt!.getTime());
    expect(await reconcileStaleCalendars(f.userId)).toEqual([]);
    expect(remoteRequest).toHaveBeenCalledTimes(1);
  });

  it("keeps permission failures paused until authorization is restored", async () => {
    const f = await fixture();
    await getDb().update(externalCalendars).set({
      syncState: "failed", syncError: GOOGLE_REAUTH_REQUIRED_MESSAGE,
      permissionLostAt: addMinutes(new Date(), -60), updatedAt: addMinutes(new Date(), -60),
    }).where(eq(externalCalendars.id, f.calendar.id));
    remoteRequest.mockResolvedValue({ items: [], nextSyncToken: "authorized" });

    expect(await reconcileStaleCalendars(f.userId, 0)).toEqual([]);
    expect(remoteRequest).not.toHaveBeenCalled();
    await restoreGoogleCalendarAuthorization(f.userId);
    expect(await reconcileStaleCalendars(f.userId)).toEqual([
      { calendarId: f.calendar.id, mode: "full", upserted: 0, deleted: 0 },
    ]);
  });

  it("allows explicit manual synchronization during the automatic cooldown", async () => {
    const f = await fixture();
    await getDb().update(externalCalendars).set({
      syncState: "pending", syncError: "temporary failure", updatedAt: new Date(),
    }).where(eq(externalCalendars.id, f.calendar.id));
    remoteRequest.mockResolvedValue({ items: [], nextSyncToken: "manual-recovery" });

    expect(await syncCalendar(f.userId, f.calendar.id)).toMatchObject({ mode: "full" });
    expect(remoteRequest).toHaveBeenCalledTimes(1);
  });

  it.each(["failed", "synced"] as const)("rechecks a concurrent %s result after claiming the lease", async (state) => {
    const f = await fixture();
    const acquireLease = leases.withCalendarOperationLease;
    vi.spyOn(leases, "withCalendarOperationLease").mockImplementationOnce(async (calendar, operation) => {
      // Simulate another instance finishing between this request's read and claim.
      await getDb().update(externalCalendars).set(state === "failed" ? {
        syncState: "pending", syncError: "another instance failed", updatedAt: new Date(),
      } : {
        syncState: "synced", syncError: null, lastSyncedAt: new Date(), updatedAt: new Date(),
      }).where(eq(externalCalendars.id, calendar.id));
      return acquireLease(calendar, operation);
    });

    expect(await reconcileStaleCalendars(f.userId)).toEqual([{
      calendarId: f.calendar.id, skipped: true, reason: state === "failed" ? "retry_cooldown" : "fresh",
    }]);
    expect(remoteRequest).not.toHaveBeenCalled();
  });
});
