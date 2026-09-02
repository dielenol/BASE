import { randomUUID } from "node:crypto";

import { and, eq, isNull } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { getDb, getPool } from "@/db/client";
import {
  calendarMutationQueue,
  calendarSyncChannels,
  externalCalendars,
  externalEvents,
  taskSeries,
  tasks,
  timeBlocks,
  users,
} from "@/db/schema";
import { saveGoogleConnection } from "@/modules/auth/repository";
import {
  deleteTimeBlock,
  processCalendarMutationQueue,
  retryFailedCalendarMutations,
  updateTimeBlock,
} from "@/modules/calendar/mutations";
import { withCalendarOperationLease } from "@/modules/calendar/operation-lease";
import {
  findSchedulingConflicts,
  getCalendarHealth,
  listCalendars,
  releaseTimeBlocksForEvents,
  restoreGoogleCalendarAuthorization,
} from "@/modules/calendar/repository";
import { syncCalendar } from "@/modules/calendar/sync";
import {
  ensureSelectedCalendarWatches,
  registerCalendarWatch,
  stopCalendarWatches,
} from "@/modules/calendar/watch";
import { generateRecurringTasks } from "@/modules/tasks/recurrence";

const email = `calendar-test-${randomUUID()}@life-os.local`;
let userId: string;
let calendarId: string;
let calendarRecord: typeof externalCalendars.$inferSelect;

beforeAll(async () => {
  const [user] = await getDb().insert(users).values({ email }).returning();
  userId = user.id;
  const [calendar] = await getDb()
    .insert(externalCalendars)
    .values({
      userId,
      googleCalendarId: `google-${randomUUID()}`,
      name: "Life OS Test",
      kind: "life_os",
      accessRole: "owner",
    })
    .returning();
  calendarId = calendar.id;
  calendarRecord = calendar;
  process.env.TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  await saveGoogleConnection(userId, {
    accessToken: "calendar-test-token",
    expiresAt: new Date(Date.now() + 60 * 60_000),
    scope: "calendar",
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

afterAll(async () => {
  await getDb().delete(users).where(eq(users.id, userId));
  await getPool().end();
});

describe("calendar mirror persistence", () => {
  it("keeps Google IDs, sync tokens and operation leases out of calendar summaries", async () => {
    const calendar = (await listCalendars(userId)).find((item) => item.id === calendarId);
    expect(calendar).toBeDefined();
    expect(calendar).not.toHaveProperty("googleCalendarId");
    expect(calendar).not.toHaveProperty("syncToken");
    expect(calendar).not.toHaveProperty("operationLeaseToken");
    expect(calendar).not.toHaveProperty("operationLeaseUntil");
  });

  it("turns invalid_grant into a recoverable authorization state", async () => {
    const [reauthUser] = await getDb()
      .insert(users)
      .values({ email: `calendar-reauth-${randomUUID()}@life-os.local` })
      .returning();

    try {
      const [reauthCalendar] = await getDb()
        .insert(externalCalendars)
        .values({
          userId: reauthUser.id,
          googleCalendarId: `reauth-${randomUUID()}`,
          name: "Reauthorization Test",
          kind: "life_os",
          accessRole: "owner",
          syncState: "synced",
        })
        .returning();
      await saveGoogleConnection(reauthUser.id, {
        accessToken: "expired-access-token",
        refreshToken: "revoked-refresh-token",
        expiresAt: new Date(Date.now() - 60_000),
        scope: "calendar",
      });
      vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(
        Response.json({ error: "invalid_grant" }, { status: 400 }),
      ));

      await expect(syncCalendar(reauthUser.id, reauthCalendar.id)).rejects.toMatchObject({
        status: 409,
        code: "GOOGLE_REAUTH_REQUIRED",
      });
      expect(await getDb()
        .select()
        .from(externalCalendars)
        .where(eq(externalCalendars.id, reauthCalendar.id)))
        .toEqual([expect.objectContaining({
          syncState: "failed",
          syncError: "Google Calendar 권한이 만료되었습니다. Google 권한을 다시 연결해주세요.",
          permissionLostAt: expect.any(Date),
        })]);
      expect(await getCalendarHealth(reauthUser.id)).toMatchObject({
        status: "permission_lost",
        canReadEvents: false,
        canScheduleTasks: false,
      });

      await saveGoogleConnection(reauthUser.id, {
        accessToken: "renewed-access-token",
        expiresAt: new Date(Date.now() + 60 * 60_000),
        scope: "calendar",
      });
      await restoreGoogleCalendarAuthorization(reauthUser.id);
      expect(await getDb()
        .select()
        .from(externalCalendars)
        .where(eq(externalCalendars.id, reauthCalendar.id)))
        .toEqual([expect.objectContaining({
          syncState: "pending",
          syncError: null,
          permissionLostAt: null,
        })]);
    } finally {
      await getDb().delete(users).where(eq(users.id, reauthUser.id));
    }
  });

  it("does not treat transparent or declined family events as conflicts", async () => {
    const [familyCalendar] = await getDb()
      .insert(externalCalendars)
      .values({
        userId,
        googleCalendarId: `family-${randomUUID()}`,
        name: "Family Test",
        kind: "family",
        accessRole: "reader",
      })
      .returning();
    const startsAt = new Date("2026-07-17T00:00:00.000Z");
    const endsAt = new Date("2026-07-17T01:00:00.000Z");
    const inserted = await getDb()
      .insert(externalEvents)
      .values([
        {
          userId,
          externalCalendarId: familyCalendar.id,
          googleEventId: `busy-${randomUUID()}`,
          title: "바쁜 일정",
          startsAt,
          endsAt,
        },
        {
          userId,
          externalCalendarId: familyCalendar.id,
          googleEventId: `free-${randomUUID()}`,
          title: "한가함 일정",
          startsAt,
          endsAt,
          transparency: "transparent",
        },
        {
          userId,
          externalCalendarId: familyCalendar.id,
          googleEventId: `declined-${randomUUID()}`,
          title: "거절한 일정",
          startsAt,
          endsAt,
          selfResponseStatus: "declined",
        },
      ])
      .returning();

    const conflicts = await findSchedulingConflicts(userId, startsAt, endsAt);
    expect(conflicts.map((event) => event.id)).toEqual([inserted[0].id]);
    await getDb().delete(externalCalendars).where(eq(externalCalendars.id, familyCalendar.id));
  });

  it("upserts duplicate webhook payloads without duplicating an event", async () => {
    const values = {
      userId,
      externalCalendarId: calendarId,
      googleEventId: "same-google-event",
      title: "first",
      startsAt: new Date("2026-07-14T00:00:00.000Z"),
      endsAt: new Date("2026-07-14T01:00:00.000Z"),
    };
    await getDb().insert(externalEvents).values(values);
    await getDb()
      .insert(externalEvents)
      .values({ ...values, title: "updated", etag: "v2" })
      .onConflictDoUpdate({
        target: [externalEvents.externalCalendarId, externalEvents.googleEventId],
        set: { title: "updated", etag: "v2" },
      });
    const rows = await getDb().select().from(externalEvents).where(eq(externalEvents.googleEventId, "same-google-event"));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ title: "updated", etag: "v2" });
  });

  it("releases a deleted Google time block while keeping its task", async () => {
    const [task] = await getDb().insert(tasks).values({ userId, title: "keep me", status: "active" }).returning();
    const [event] = await getDb()
      .insert(externalEvents)
      .values({
        userId,
        externalCalendarId: calendarId,
        googleEventId: `delete-${randomUUID()}`,
        title: task.title,
        startsAt: new Date("2026-07-15T00:00:00.000Z"),
        endsAt: new Date("2026-07-15T01:00:00.000Z"),
      })
      .returning();
    await getDb().insert(timeBlocks).values({
      userId,
      taskId: task.id,
      externalCalendarId: calendarId,
      externalEventId: event.id,
      startsAt: event.startsAt,
      endsAt: event.endsAt,
    });
    await releaseTimeBlocksForEvents([event.id]);
    expect(await getDb().select().from(timeBlocks).where(eq(timeBlocks.taskId, task.id))).toHaveLength(0);
    expect(await getDb().select().from(tasks).where(eq(tasks.id, task.id))).toHaveLength(1);
  });

  it("updates and cancels a pending time block without duplicating its queue item", async () => {
    const [task] = await getDb()
      .insert(tasks)
      .values({ userId, title: "pending block", status: "active" })
      .returning();
    const [block] = await getDb()
      .insert(timeBlocks)
      .values({
        userId,
        taskId: task.id,
        externalCalendarId: calendarId,
        startsAt: new Date("2026-07-16T00:00:00.000Z"),
        endsAt: new Date("2026-07-16T01:00:00.000Z"),
        syncState: "pending",
      })
      .returning();
    const [event] = await getDb()
      .insert(externalEvents)
      .values({
        userId,
        externalCalendarId: calendarId,
        googleEventId: `pending-${randomUUID()}`,
        title: task.title,
        startsAt: block.startsAt,
        endsAt: block.endsAt,
        syncState: "pending",
      })
      .returning();
    await getDb()
      .update(timeBlocks)
      .set({ externalEventId: event.id })
      .where(eq(timeBlocks.id, block.id));
    const [queued] = await getDb()
      .insert(calendarMutationQueue)
      .values({
        userId,
        externalCalendarId: calendarId,
        externalEventId: event.id,
        operation: "create_event",
        payload: {
          summary: task.title,
          startsAt: block.startsAt.toISOString(),
          endsAt: block.endsAt.toISOString(),
        },
      })
      .returning();

    const startsAt = new Date("2026-07-16T02:30:00.000Z");
    const endsAt = new Date("2026-07-16T04:00:00.000Z");
    expect(
      await updateTimeBlock(userId, block.id, {
        startsAt,
        endsAt,
        timeZone: "Asia/Seoul",
        force: false,
      }),
    ).toMatchObject({ queued: true, queueId: queued.id });
    const [updatedQueue] = await getDb()
      .select()
      .from(calendarMutationQueue)
      .where(eq(calendarMutationQueue.id, queued.id));
    expect(updatedQueue.payload).toMatchObject({
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
    });
    expect(await getDb().select().from(timeBlocks).where(eq(timeBlocks.id, block.id))).toEqual([
      expect.objectContaining({ startsAt, endsAt }),
    ]);

    expect(await deleteTimeBlock(userId, block.id)).toMatchObject({
      queued: false,
      canceledPendingCreate: true,
    });
    expect(await getDb().select().from(timeBlocks).where(eq(timeBlocks.id, block.id))).toEqual([]);
    expect(await getDb().select().from(externalEvents).where(eq(externalEvents.id, event.id))).toEqual([]);
    expect(
      await getDb().select().from(calendarMutationQueue).where(eq(calendarMutationQueue.id, queued.id)),
    ).toEqual([]);
  });

  it("serializes operations for the same calendar and releases the lease", async () => {
    let releaseFirst!: () => void;
    let markStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    const hold = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });

    const first = withCalendarOperationLease(calendarRecord, async () => {
      markStarted();
      await hold;
      return "first";
    });
    await started;

    expect(await withCalendarOperationLease(calendarRecord, async () => "second")).toEqual({
      acquired: false,
    });
    releaseFirst();
    expect(await first).toEqual({ acquired: true, value: "first" });
    expect(await withCalendarOperationLease(calendarRecord, async () => "third")).toEqual({
      acquired: true,
      value: "third",
    });
  });

  it("keeps queued changes through a 410 full resync", async () => {
    const [event] = await getDb()
      .insert(externalEvents)
      .values({
        userId,
        externalCalendarId: calendarId,
        googleEventId: `queued-update-${randomUUID()}`,
        title: "대기 중인 수정",
        startsAt: new Date("2026-07-18T00:00:00.000Z"),
        endsAt: new Date("2026-07-18T01:00:00.000Z"),
        syncState: "pending",
        lastSyncedAt: new Date("2026-07-01T00:00:00.000Z"),
      })
      .returning();
    const [queued] = await getDb()
      .insert(calendarMutationQueue)
      .values({
        userId,
        externalCalendarId: calendarId,
        externalEventId: event.id,
        operation: "update_event",
        payload: {
          summary: "대기 중인 수정",
          startsAt: event.startsAt.toISOString(),
          endsAt: event.endsAt.toISOString(),
        },
      })
      .returning();
    await getDb()
      .update(externalCalendars)
      .set({ syncToken: "expired-token" })
      .where(eq(externalCalendars.id, calendarId));

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ error: { errors: [{ reason: "fullSyncRequired" }] } }),
          { status: 410, headers: { "content-type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ items: [], nextSyncToken: "fresh-token" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    expect(await syncCalendar(userId, calendarId)).toMatchObject({
      calendarId,
      mode: "full",
    });
    expect(
      await getDb().select().from(calendarMutationQueue).where(eq(calendarMutationQueue.id, queued.id)),
    ).toEqual([expect.objectContaining({ status: "pending", externalEventId: event.id })]);
    expect(await getDb().select().from(externalEvents).where(eq(externalEvents.id, event.id))).toEqual([
      expect.objectContaining({ deletedAt: null, syncState: "pending" }),
    ]);

    await getDb().delete(calendarMutationQueue).where(eq(calendarMutationQueue.id, queued.id));
    await getDb().delete(externalEvents).where(eq(externalEvents.id, event.id));
  });

  it("keeps a permanently failed create and its time block through a full resync", async () => {
    const [task] = await getDb()
      .insert(tasks)
      .values({ userId, title: "실패한 시간 블록", status: "active" })
      .returning();
    const [event] = await getDb()
      .insert(externalEvents)
      .values({
        userId,
        externalCalendarId: calendarId,
        googleEventId: `failed-create-${randomUUID()}`,
        title: "아직 Google에 없는 일정",
        startsAt: new Date("2026-07-19T00:00:00.000Z"),
        endsAt: new Date("2026-07-19T01:00:00.000Z"),
        syncState: "failed",
        lastSyncedAt: new Date("2026-07-01T00:00:00.000Z"),
      })
      .returning();
    const [block] = await getDb()
      .insert(timeBlocks)
      .values({
        userId,
        taskId: task.id,
        externalCalendarId: calendarId,
        externalEventId: event.id,
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        syncState: "failed",
      })
      .returning();
    const [queued] = await getDb()
      .insert(calendarMutationQueue)
      .values({
        userId,
        externalCalendarId: calendarId,
        externalEventId: event.id,
        operation: "create_event",
        status: "failed",
        attempts: 8,
        payload: {
          summary: "아직 Google에 없는 일정",
          startsAt: event.startsAt.toISOString(),
          endsAt: event.endsAt.toISOString(),
        },
      })
      .returning();
    await getDb()
      .update(externalCalendars)
      .set({ syncToken: "expired-token" })
      .where(eq(externalCalendars.id, calendarId));

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ error: { errors: [{ reason: "fullSyncRequired" }] } }),
          { status: 410, headers: { "content-type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ items: [], nextSyncToken: "fresh-token" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    expect(await syncCalendar(userId, calendarId)).toMatchObject({ mode: "full" });
    expect(await getDb().select().from(externalEvents).where(eq(externalEvents.id, event.id)))
      .toEqual([expect.objectContaining({ deletedAt: null, syncState: "failed" })]);
    expect(await getDb().select().from(timeBlocks).where(eq(timeBlocks.id, block.id)))
      .toEqual([expect.objectContaining({ externalEventId: event.id })]);

    await getDb().delete(calendarMutationQueue).where(eq(calendarMutationQueue.id, queued.id));
    await getDb().delete(timeBlocks).where(eq(timeBlocks.id, block.id));
    await getDb().delete(externalEvents).where(eq(externalEvents.id, event.id));
    await getDb().delete(tasks).where(eq(tasks.id, task.id));
  });

  it("keeps the existing mirror when the 410 recovery fetch fails", async () => {
    const [event] = await getDb()
      .insert(externalEvents)
      .values({
        userId,
        externalCalendarId: calendarId,
        googleEventId: `recovery-failure-${randomUUID()}`,
        title: "기존 일정",
        startsAt: new Date("2026-07-18T03:00:00.000Z"),
        endsAt: new Date("2026-07-18T04:00:00.000Z"),
      })
      .returning();
    await getDb()
      .update(externalCalendars)
      .set({ syncToken: "expired-again" })
      .where(eq(externalCalendars.id, calendarId));

    vi.stubGlobal(
      "fetch",
      vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({ error: { errors: [{ reason: "fullSyncRequired" }] } }),
            { status: 410, headers: { "content-type": "application/json" } },
          ),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({ error: { errors: [{ reason: "backendError" }] } }),
            { status: 503, headers: { "content-type": "application/json" } },
          ),
        ),
    );

    await expect(syncCalendar(userId, calendarId)).rejects.toThrow("backendError");
    expect(await getDb().select().from(externalEvents).where(eq(externalEvents.id, event.id))).toEqual([
      expect.objectContaining({ deletedAt: null, title: "기존 일정" }),
    ]);

    await getDb().delete(externalEvents).where(eq(externalEvents.id, event.id));
  });

  it("claims a queued mutation once across concurrent workers", async () => {
    const googleEventId = randomUUID().replaceAll("-", "");
    const [event] = await getDb()
      .insert(externalEvents)
      .values({
        userId,
        externalCalendarId: calendarId,
        googleEventId,
        title: "한 번만 생성",
        startsAt: new Date("2026-07-19T00:00:00.000Z"),
        endsAt: new Date("2026-07-19T01:00:00.000Z"),
        syncState: "pending",
      })
      .returning();
    const [queued] = await getDb()
      .insert(calendarMutationQueue)
      .values({
        userId,
        externalCalendarId: calendarId,
        externalEventId: event.id,
        operation: "create_event",
        payload: {
          googleEventId,
          summary: "한 번만 생성",
          startsAt: event.startsAt.toISOString(),
          endsAt: event.endsAt.toISOString(),
        },
      })
      .returning();
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          id: googleEventId,
          etag: "created-once",
          summary: "한 번만 생성",
          start: { dateTime: event.startsAt.toISOString() },
          end: { dateTime: event.endsAt.toISOString() },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const results = await Promise.all([
      processCalendarMutationQueue(1),
      processCalendarMutationQueue(1),
    ]);
    expect(results.flat()).toEqual([
      expect.objectContaining({ id: queued.id, status: "completed" }),
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(
      await getDb().select().from(calendarMutationQueue).where(eq(calendarMutationQueue.id, queued.id)),
    ).toEqual([expect.objectContaining({ status: "succeeded" })]);
  });

  it("keeps queue diagnostics when a mirrored event is removed", async () => {
    const [event] = await getDb()
      .insert(externalEvents)
      .values({
        userId,
        externalCalendarId: calendarId,
        googleEventId: `removed-${randomUUID()}`,
        title: "삭제된 미러",
        startsAt: new Date("2026-07-20T00:00:00.000Z"),
        endsAt: new Date("2026-07-20T01:00:00.000Z"),
      })
      .returning();
    const [queued] = await getDb()
      .insert(calendarMutationQueue)
      .values({
        userId,
        externalCalendarId: calendarId,
        externalEventId: event.id,
        operation: "update_event",
        payload: {},
      })
      .returning();

    await getDb().delete(externalEvents).where(eq(externalEvents.id, event.id));
    expect(
      await getDb().select().from(calendarMutationQueue).where(eq(calendarMutationQueue.id, queued.id)),
    ).toEqual([expect.objectContaining({ externalEventId: null, status: "pending" })]);
  });

  it("requeues failed mutations and clears failed mirror state", async () => {
    const [task] = await getDb()
      .insert(tasks)
      .values({ userId, title: "다시 시도할 블록", status: "active" })
      .returning();
    const [event] = await getDb()
      .insert(externalEvents)
      .values({
        userId,
        externalCalendarId: calendarId,
        googleEventId: `retry-${randomUUID()}`,
        title: task.title,
        startsAt: new Date("2026-07-21T00:00:00.000Z"),
        endsAt: new Date("2026-07-21T01:00:00.000Z"),
        syncState: "failed",
        syncError: "failed",
      })
      .returning();
    await getDb().insert(timeBlocks).values({
      userId,
      taskId: task.id,
      externalCalendarId: calendarId,
      externalEventId: event.id,
      startsAt: event.startsAt,
      endsAt: event.endsAt,
      syncState: "failed",
      syncError: "failed",
    });
    const [failed] = await getDb()
      .insert(calendarMutationQueue)
      .values({
        userId,
        externalCalendarId: calendarId,
        externalEventId: event.id,
        operation: "update_event",
        payload: {},
        status: "failed",
        attempts: 8,
        lastError: "failed",
        completedAt: new Date(),
      })
      .returning();

    expect(await retryFailedCalendarMutations(userId)).toEqual([
      { id: failed.id, externalEventId: event.id },
    ]);
    expect(
      await getDb().select().from(calendarMutationQueue).where(eq(calendarMutationQueue.id, failed.id)),
    ).toEqual([
      expect.objectContaining({
        status: "pending",
        attempts: 0,
        lastError: null,
        completedAt: null,
      }),
    ]);
    expect(await getDb().select().from(externalEvents).where(eq(externalEvents.id, event.id))).toEqual([
      expect.objectContaining({ syncState: "pending", syncError: null }),
    ]);
    expect(await getDb().select().from(timeBlocks).where(eq(timeBlocks.externalEventId, event.id))).toEqual([
      expect.objectContaining({ syncState: "pending", syncError: null }),
    ]);
  });

  it("keeps and stops a healthy change-notification channel", async () => {
    const [channel] = await getDb()
      .insert(calendarSyncChannels)
      .values({
        userId,
        externalCalendarId: calendarId,
        channelId: randomUUID(),
        resourceId: randomUUID(),
        expiresAt: new Date(Date.now() + 3 * 24 * 60 * 60_000),
      })
      .returning();

    expect(await ensureSelectedCalendarWatches(userId)).toContainEqual({
      calendarId,
      status: "active",
    });
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    await getDb()
      .update(externalCalendars)
      .set({ isSelected: false })
      .where(eq(externalCalendars.id, calendarId));
    expect(await stopCalendarWatches(userId, calendarId)).toEqual([channel.id]);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(
      await getDb().select().from(calendarSyncChannels).where(eq(calendarSyncChannels.id, channel.id)),
    ).toEqual([expect.objectContaining({ stoppedAt: expect.any(Date) })]);
    await getDb()
      .update(externalCalendars)
      .set({ isSelected: true })
      .where(eq(externalCalendars.id, calendarId));
  });

  it("serializes watch renewal and stops the superseded Google channel", async () => {
    const [expiring] = await getDb()
      .insert(calendarSyncChannels)
      .values({
        userId,
        externalCalendarId: calendarId,
        channelId: randomUUID(),
        resourceId: randomUUID(),
        expiresAt: new Date(Date.now() + 24 * 60 * 60_000),
      })
      .returning();
    const nextChannelId = randomUUID();
    const nextResourceId = randomUUID();
    let releaseWatch!: () => void;
    let notifyWatchStarted!: () => void;
    const watchRelease = new Promise<void>((resolve) => { releaseWatch = resolve; });
    const watchStarted = new Promise<void>((resolve) => { notifyWatchStarted = resolve; });
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.endsWith("/events/watch")) {
        notifyWatchStarted();
        await watchRelease;
        return Response.json({
          id: nextChannelId,
          resourceId: nextResourceId,
          expiration: String(Date.now() + 7 * 24 * 60 * 60_000),
        });
      }
      if (url.endsWith("/channels/stop")) return new Response(null, { status: 204 });
      throw new Error(`Unexpected Google request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const firstRegistration = registerCalendarWatch(userId, calendarId);
    await watchStarted;
    await expect(registerCalendarWatch(userId, calendarId)).resolves.toMatchObject({
      id: expiring.id,
    });
    releaseWatch();
    const next = await firstRegistration;

    expect(next).toMatchObject({ channelId: nextChannelId, resourceId: nextResourceId });
    const watchRequests = fetchMock.mock.calls
      .filter(([input]) => String(input).endsWith("/events/watch"));
    expect(watchRequests).toHaveLength(1);
    const watchBody = JSON.parse(String(watchRequests[0]?.[1]?.body)) as Record<string, unknown>;
    expect(watchBody).toMatchObject({
      type: "web_hook",
      address: "https://life-os.test/api/v1/calendar/webhook",
      params: { ttl: "604800" },
    });
    expect(watchBody).not.toHaveProperty("expiration");
    expect(fetchMock.mock.calls.filter(([input]) => String(input).endsWith("/channels/stop")))
      .toHaveLength(1);
    expect(await getDb()
      .select()
      .from(calendarSyncChannels)
      .where(eq(calendarSyncChannels.id, expiring.id)))
      .toEqual([expect.objectContaining({ stoppedAt: expect.any(Date) })]);
    expect(await getDb()
      .select()
      .from(calendarSyncChannels)
      .where(and(
        eq(calendarSyncChannels.externalCalendarId, calendarId),
        isNull(calendarSyncChannels.stoppedAt),
      )))
      .toEqual([expect.objectContaining({ id: next.id })]);

    await getDb()
      .update(calendarSyncChannels)
      .set({ stoppedAt: new Date() })
      .where(eq(calendarSyncChannels.id, next.id));
  });

  it("does not leave a watch active when the calendar is deselected during renewal", async () => {
    const [expiring] = await getDb()
      .insert(calendarSyncChannels)
      .values({
        userId,
        externalCalendarId: calendarId,
        channelId: randomUUID(),
        resourceId: randomUUID(),
        expiresAt: new Date(Date.now() + 24 * 60 * 60_000),
      })
      .returning();
    const nextChannelId = randomUUID();
    const nextResourceId = randomUUID();
    let releaseWatch!: () => void;
    let notifyWatchStarted!: () => void;
    const watchRelease = new Promise<void>((resolve) => { releaseWatch = resolve; });
    const watchStarted = new Promise<void>((resolve) => { notifyWatchStarted = resolve; });
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.endsWith("/events/watch")) {
        notifyWatchStarted();
        await watchRelease;
        return Response.json({
          id: nextChannelId,
          resourceId: nextResourceId,
          expiration: String(Date.now() + 7 * 24 * 60 * 60_000),
        });
      }
      if (url.endsWith("/channels/stop")) return new Response(null, { status: 204 });
      throw new Error(`Unexpected Google request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    try {
      const registration = registerCalendarWatch(userId, calendarId);
      const registrationRejected = expect(registration).rejects.toMatchObject({
        status: 409,
        code: "CALENDAR_NOT_SELECTED",
      });
      await watchStarted;
      await getDb()
        .update(externalCalendars)
        .set({ isSelected: false })
        .where(eq(externalCalendars.id, calendarId));
      const stopping = stopCalendarWatches(userId, calendarId);

      releaseWatch();
      await registrationRejected;
      await expect(stopping).resolves.toEqual([]);

      expect(fetchMock.mock.calls.filter(([input]) => String(input).endsWith("/events/watch")))
        .toHaveLength(1);
      expect(fetchMock.mock.calls.filter(([input]) => String(input).endsWith("/channels/stop")))
        .toHaveLength(2);
      expect(await getDb()
        .select()
        .from(calendarSyncChannels)
        .where(and(
          eq(calendarSyncChannels.externalCalendarId, calendarId),
          isNull(calendarSyncChannels.stoppedAt),
        )))
        .toEqual([]);
      expect(await getDb()
        .select()
        .from(calendarSyncChannels)
        .where(eq(calendarSyncChannels.id, expiring.id)))
        .toEqual([expect.objectContaining({ stoppedAt: expect.any(Date) })]);
    } finally {
      releaseWatch();
      await getDb()
        .update(externalCalendars)
        .set({ isSelected: true })
        .where(eq(externalCalendars.id, calendarId));
      await getDb()
        .update(calendarSyncChannels)
        .set({ stoppedAt: new Date() })
        .where(and(
          eq(calendarSyncChannels.externalCalendarId, calendarId),
          isNull(calendarSyncChannels.stoppedAt),
        ));
    }
  });
});

describe("recurring task persistence", () => {
  it("keeps one open occurrence and remains idempotent", async () => {
    const startsAt = new Date("2026-07-14T00:00:00.000Z");
    const [series] = await getDb()
      .insert(taskSeries)
      .values({
        userId,
        title: "repeat me",
        rrule: "FREQ=DAILY",
        startsAt,
        nextOccurrenceAt: startsAt,
        generationHorizonDays: 7,
        taskTemplate: { status: "active" },
      })
      .returning();

    await generateRecurringTasks(userId, startsAt);
    await generateRecurringTasks(userId, startsAt);
    const occurrences = await getDb().select().from(tasks).where(eq(tasks.seriesId, series.id));
    expect(occurrences).toHaveLength(1);
    expect(occurrences.every((task) => task.seriesOccurrenceAt)).toBe(true);
  });
});
