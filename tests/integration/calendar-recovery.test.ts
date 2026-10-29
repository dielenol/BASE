import { randomUUID } from "node:crypto";
import { addMinutes } from "date-fns";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { getDb, getPool } from "@/db/client";
import { calendarMutationQueue, externalCalendars, externalEvents, notificationJobs, notificationPreferences, pushSubscriptions, tasks, timeBlocks, users } from "@/db/schema";
import { encryptSecret } from "@/lib/crypto";
import { buildBackupEnvelope, previewBackupRestore, restoreEncryptedBackup } from "@/modules/backups/service";
import { GoogleCalendarApiError } from "@/modules/calendar/errors";
import { createTimeBlock, enqueueCalendarIntent, enqueueTimeBlockInTransaction, inspectCalendarOrphan, processCalendarMutationQueue, resolveCalendarIntent, resolveCalendarOrphan, retryFailedCalendarMutations, updateCalendarEvent } from "@/modules/calendar/mutations";
import { syncCalendar } from "@/modules/calendar/sync";
import * as calendarRepository from "@/modules/calendar/repository";
import { syncTimeBlockReminderJobInTransaction } from "@/modules/notifications/repository";
import type { CalendarEventInput, GoogleCalendarEvent } from "@/modules/calendar/types";

const { remoteRequest } = vi.hoisted(() => ({ remoteRequest: vi.fn() }));
vi.mock("@/modules/calendar/google-client", () => ({ googleCalendarRequest: remoteRequest, calendarPath: (calendarId: string, suffix = "") => `/calendars/${encodeURIComponent(calendarId)}${suffix}` }));
vi.mock("@/modules/notifications/wake", () => ({ scheduleWorkerWake: vi.fn() }));
const ownerIds: string[] = [];
afterEach(() => { vi.restoreAllMocks(); vi.resetAllMocks(); });
afterAll(async () => { for (const id of ownerIds) await getDb().delete(users).where(eq(users.id, id)); await getPool().end(); });

async function fixture() {
  const [user] = await getDb().insert(users).values({ email: `calendar-recovery-${randomUUID()}@life-os.local`, timeZone: "Asia/Seoul" }).returning();
  ownerIds.push(user.id);
  const [calendar] = await getDb().insert(externalCalendars).values({ userId: user.id, googleCalendarId: `recovery-${randomUUID()}`, name: "Life OS", kind: "life_os", accessRole: "owner" }).returning();
  const [task] = await getDb().insert(tasks).values({ userId: user.id, title: "원자적 시간 배치", status: "active" }).returning();
  await getDb().insert(notificationPreferences).values({ userId: user.id, kind: "time_block_reminder", enabled: true, leadMinutes: 10 });
  await getDb().insert(pushSubscriptions).values({ userId: user.id, endpoint: `https://push.test/${randomUUID()}`, p256dh: "test-key", auth: "test-auth" });
  const startsAt = addMinutes(new Date(), 60); const endsAt = addMinutes(startsAt, 30);
  return { userId: user.id, calendar, task, input: { taskId: task.id, startsAt, endsAt, timeZone: "Asia/Seoul", force: true } };
}
async function syncedFixture() {
  const base = await fixture();
  const [event] = await getDb().insert(externalEvents).values({ userId: base.userId, externalCalendarId: base.calendar.id, googleEventId: randomUUID().replaceAll("-", ""), title: "원격 원본", etag: "v1", startsAt: base.input.startsAt, endsAt: base.input.endsAt, syncState: "synced" }).returning();
  const [block] = await getDb().insert(timeBlocks).values({ userId: base.userId, taskId: base.task.id, externalCalendarId: base.calendar.id, externalEventId: event.id, startsAt: event.startsAt, endsAt: event.endsAt, timeZone: "Asia/Seoul", syncState: "synced" }).returning();
  await getDb().transaction((tx) => syncTimeBlockReminderJobInTransaction(tx, block));
  return { ...base, event, block };
}
function eventInput(f: Awaited<ReturnType<typeof syncedFixture>>, summary = "로컬 다음 변경"): CalendarEventInput {
  return { summary, startsAt: addMinutes(f.event.startsAt, 15).toISOString(), endsAt: addMinutes(f.event.endsAt, 15).toISOString(), timeZone: "Asia/Seoul", extendedProperties: { private: { lifeOsTaskId: f.task.id, lifeOsTimeBlockId: f.block.id } } };
}
function remoteEvent(event: typeof externalEvents.$inferSelect, changes: Partial<GoogleCalendarEvent> = {}): GoogleCalendarEvent {
  return { id: event.googleEventId, etag: "remote-v2", summary: event.title, start: { dateTime: event.startsAt.toISOString(), timeZone: event.timeZone }, end: { dateTime: event.endsAt.toISOString(), timeZone: event.timeZone }, status: "confirmed", ...changes };
}
async function queueCreate(f: Awaited<ReturnType<typeof fixture>>) { return getDb().transaction((tx) => enqueueTimeBlockInTransaction(tx, f.userId, f.calendar, f.input)); }
async function readIntent(id: string) { return (await getDb().select().from(calendarMutationQueue).where(eq(calendarMutationQueue.id, id)))[0]; }
async function readEvent(id: string) { return (await getDb().select().from(externalEvents).where(eq(externalEvents.id, id)))[0]; }
async function reminder(blockId: string) { return (await getDb().select().from(notificationJobs).where(eq(notificationJobs.sourceId, blockId)))[0]; }
function pauseCalendarLookup() {
  const lookup = calendarRepository.getOwnedCalendar;
  let release!: () => void;
  let entered!: () => void;
  const waiting = new Promise<void>((resolve) => { entered = resolve; });
  const gate = new Promise<void>((resolve) => { release = resolve; });
  vi.spyOn(calendarRepository, "getOwnedCalendar").mockImplementationOnce(async (userId, id) => {
    entered();
    await gate;
    return lookup(userId, id);
  });
  return { waiting, release };
}
async function expectEmptyReadOnlyScan(userId: string, intentId?: string) {
  const query = vi.spyOn(getPool(), "query");
  const transaction = vi.spyOn(getDb(), "transaction");
  expect(await processCalendarMutationQueue(1, userId, intentId)).toEqual([]);
  expect(query).toHaveBeenCalledOnce();
  expect(transaction).not.toHaveBeenCalled();
  expect(remoteRequest).not.toHaveBeenCalled();
  query.mockRestore();
  transaction.mockRestore();
}

describe("calendar recovery transaction and concurrency regressions", () => {
  it("checks an empty queue with one read and no transaction", async () => {
    const f = await fixture();
    await expectEmptyReadOnlyScan(f.userId);
  });
  it.each(["user", "intent", "both"])("keeps the %s scope on the empty-queue preflight", async (scope) => {
    const f = await fixture(); const queued = await queueCreate(f);
    await expectEmptyReadOnlyScan(
      scope === "intent" ? f.userId : randomUUID(),
      scope === "user" ? undefined : scope === "intent" ? randomUUID() : queued.intent.id,
    );
    expect((await readIntent(queued.intent.id)).status).toBe("pending");
  });
  it("does not claim a pending retry before its available time", async () => {
    const f = await fixture(); const queued = await queueCreate(f);
    await getDb().update(calendarMutationQueue).set({ availableAt: sql`now() + interval '1 minute'`, attempts: 1 }).where(eq(calendarMutationQueue.id, queued.intent.id));
    await expectEmptyReadOnlyScan(f.userId, queued.intent.id);
    expect(await readIntent(queued.intent.id)).toMatchObject({ status: "pending", attempts: 1, processingToken: null });
  });
  it("leaves a processing claim younger than fifteen minutes untouched", async () => {
    const f = await fixture(); const queued = await queueCreate(f); const token = randomUUID();
    await getDb().update(calendarMutationQueue).set({ status: "processing", processingToken: token, processingStartedAt: sql`now() - interval '14 minutes'` }).where(eq(calendarMutationQueue.id, queued.intent.id));
    await expectEmptyReadOnlyScan(f.userId, queued.intent.id);
    expect(await readIntent(queued.intent.id)).toMatchObject({ status: "processing", processingToken: token });
  });
  it("recovers a stale processing claim older than fifteen minutes", async () => {
    const f = await fixture(); const queued = await queueCreate(f); const token = randomUUID();
    await getDb().update(calendarMutationQueue).set({ status: "processing", processingToken: token, processingStartedAt: sql`now() - interval '16 minutes'` }).where(eq(calendarMutationQueue.id, queued.intent.id));
    remoteRequest.mockImplementationOnce(async () => {
      const claimed = await readIntent(queued.intent.id);
      expect(claimed.status).toBe("processing");
      expect(claimed.processingToken).not.toBe(token);
      return remoteEvent(queued.event);
    });
    expect(await processCalendarMutationQueue(1, f.userId, queued.intent.id)).toEqual([{ id: queued.intent.id, status: "completed" }]);
    expect(remoteRequest).toHaveBeenCalledOnce();
    expect(await readIntent(queued.intent.id)).toMatchObject({ status: "succeeded", processingToken: null });
  });
  it("rechecks a preflight match when a concurrent processor claims it first", async () => {
    const f = await fixture(); const queued = await queueCreate(f);
    const db = getDb(); const transaction = db.transaction.bind(db);
    let release!: () => void; let entered!: () => void;
    const waiting = new Promise<void>((resolve) => { entered = resolve; });
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const pausedTransaction: typeof db.transaction = async (callback, config) => {
      entered();
      await gate;
      return transaction(callback, config);
    };
    vi.spyOn(db, "transaction").mockImplementationOnce(pausedTransaction);
    remoteRequest.mockResolvedValue(remoteEvent(queued.event));
    const first = processCalendarMutationQueue(1, f.userId, queued.intent.id);
    try {
      await waiting;
      expect(await processCalendarMutationQueue(1, f.userId, queued.intent.id)).toEqual([{ id: queued.intent.id, status: "completed" }]);
      release();
      expect(await first).toEqual([]);
      expect(remoteRequest).toHaveBeenCalledOnce();
      expect((await readIntent(queued.intent.id)).status).toBe("succeeded");
    } finally { release(); await Promise.allSettled([first]); }
  });

  it("blocks restore after a processor claims but before it acquires its calendar lease", async () => {
    const f = await fixture(); const queued = await queueCreate(f);
    const ciphertext = encryptSecret(JSON.stringify(await buildBackupEnvelope(f.userId)), "BACKUP_ENCRYPTION_KEY");
    await getDb().update(tasks).set({ title: "복원 전 현재 데이터" }).where(eq(tasks.id, f.task.id));
    const paused = pauseCalendarLookup();
    remoteRequest.mockResolvedValue(remoteEvent(queued.event));
    const processing = processCalendarMutationQueue(1, f.userId, queued.intent.id);
    try {
      await paused.waiting;
      const claimed = await readIntent(queued.intent.id);
      expect(claimed.status).toBe("processing");
      const beforeCalendar = (await getDb().select().from(externalCalendars).where(eq(externalCalendars.id, f.calendar.id)))[0];
      expect(beforeCalendar.operationLeaseToken).toBeNull();
      const beforeEvent = await readEvent(queued.event.id); const beforeReminder = await reminder(queued.timeBlockId);
      const preview = await previewBackupRestore(f.userId, ciphertext);
      await expect(restoreEncryptedBackup(f.userId, ciphertext, preview.sha256, preview.currentRevision)).rejects.toMatchObject({ status: 409, code: "BACKUP_CALENDAR_BUSY" });
      expect(await readIntent(queued.intent.id)).toEqual(claimed);
      expect(await readEvent(queued.event.id)).toEqual(beforeEvent);
      expect(await reminder(queued.timeBlockId)).toEqual(beforeReminder);
      expect((await getDb().select().from(externalCalendars).where(eq(externalCalendars.id, f.calendar.id)))[0]).toEqual(beforeCalendar);
      expect((await getDb().select().from(tasks).where(eq(tasks.id, f.task.id)))[0].title).toBe("복원 전 현재 데이터");
      expect(remoteRequest).not.toHaveBeenCalled();
      paused.release();
      expect(await processing).toEqual([{ id: queued.intent.id, status: "completed" }]);
      expect(remoteRequest).toHaveBeenCalledOnce();
      const freshPreview = await previewBackupRestore(f.userId, ciphertext);
      expect(await restoreEncryptedBackup(f.userId, ciphertext, freshPreview.sha256, freshPreview.currentRevision)).toMatchObject({ pausedCalendarIntents: 1 });
      expect(await readIntent(queued.intent.id)).toMatchObject({ status: "paused", processingToken: null, processingStartedAt: null });
      expect((await getDb().select().from(tasks).where(eq(tasks.id, f.task.id)))[0].title).toBe(f.task.title);
      expect(remoteRequest).toHaveBeenCalledOnce();
    } finally { paused.release(); await Promise.allSettled([processing]); }
  });
  it.each(["paused", "replacement claim"])("sends no remote mutation if the intent becomes %s before calendar lease acquisition", async (mode) => {
    const f = await fixture(); const queued = await queueCreate(f);
    const paused = pauseCalendarLookup(); const replacementToken = randomUUID();
    remoteRequest.mockResolvedValue(remoteEvent(queued.event));
    const processing = processCalendarMutationQueue(1, f.userId, queued.intent.id);
    try {
      await paused.waiting;
      expect((await readIntent(queued.intent.id)).status).toBe("processing");
      await getDb().update(calendarMutationQueue).set(mode === "paused"
        ? { status: "paused", processingToken: null, processingStartedAt: null }
        : { processingToken: replacementToken }).where(eq(calendarMutationQueue.id, queued.intent.id));
      const currentIntent = await readIntent(queued.intent.id); const currentEvent = await readEvent(queued.event.id);
      paused.release();
      expect(await processing).toEqual([{ id: queued.intent.id, status: "superseded" }]);
      expect(remoteRequest).not.toHaveBeenCalled();
      expect(await readIntent(queued.intent.id)).toEqual(currentIntent);
      expect(await readEvent(queued.event.id)).toEqual(currentEvent);
      expect((await getDb().select().from(externalCalendars).where(eq(externalCalendars.id, f.calendar.id)))[0]).toMatchObject({ operationLeaseToken: null, operationLeaseUntil: null });
    } finally { paused.release(); await Promise.allSettled([processing]); }
  });
  it("claims database-due work even when the application clock trails the database", async () => {
    const f = await fixture();
    const queued = await queueCreate(f);
    await getDb().update(calendarMutationQueue).set({ availableAt: sql`now()` }).where(eq(calendarMutationQueue.id, queued.intent.id));
    const event = await readEvent(queued.intent.externalEventId!);
    remoteRequest.mockResolvedValue(remoteEvent(event));
    const earlierApplicationTime = Date.now() - 1000;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(earlierApplicationTime);
    try {
      expect(await processCalendarMutationQueue(1, f.userId)).toEqual([{ id: queued.intent.id, status: "completed" }]);
      expect(remoteRequest).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it.each(["success", "forbidden"])("does not overwrite a replacement lease's calendar status after a late sync %s", async (outcome) => {
    const f = await syncedFixture();
    const replacement = randomUUID();
    remoteRequest.mockImplementationOnce(async () => {
      await getDb().update(externalCalendars).set({ operationLeaseToken: replacement, operationLeaseUntil: addMinutes(new Date(), 10), syncState: "synced", syncError: null, permissionLostAt: null, syncToken: "new-sync-token" }).where(eq(externalCalendars.id, f.calendar.id));
      if (outcome === "forbidden") throw new GoogleCalendarApiError(403, "late forbidden");
      return { items: [remoteEvent(f.event, { summary: "old snapshot" })], nextSyncToken: "old-sync-token" };
    });
    await expect(syncCalendar(f.userId, f.calendar.id, true)).rejects.toThrow();
    const [calendar] = await getDb().select().from(externalCalendars).where(eq(externalCalendars.id, f.calendar.id));
    expect(calendar).toMatchObject({ operationLeaseToken: replacement, syncState: "synced", syncError: null, permissionLostAt: null, syncToken: "new-sync-token" });
    expect((await readEvent(f.event.id)).title).toBe(f.event.title);
  });
  it("requires inspection and explicit conditional deletion for a recovered legacy tombstone", async () => {
    const f = await syncedFixture();
    await getDb().update(externalEvents).set({ recoveryRequired: true, deletedAt: new Date(), syncState: "pending" }).where(eq(externalEvents.id, f.event.id));
    remoteRequest.mockResolvedValue(remoteEvent(f.event));
    const inspection = await inspectCalendarOrphan(f.userId, f.event.id);
    expect(inspection.localDeleted).toBe(true);
    await expect(resolveCalendarOrphan(f.userId, f.event.id, { action: "delete", expectedUpdatedAt: inspection.updatedAt, remoteEtag: "stale" })).rejects.toMatchObject({ code: "REMOTE_CHANGED" });
    expect(await getDb().select().from(calendarMutationQueue).where(eq(calendarMutationQueue.userId, f.userId))).toEqual([]);
    const result = await resolveCalendarOrphan(f.userId, f.event.id, { action: "delete", expectedUpdatedAt: inspection.updatedAt, remoteEtag: inspection.remoteEtag });
    expect(result.queued).toBe(true);
    const [intent] = await getDb().select().from(calendarMutationQueue).where(eq(calendarMutationQueue.userId, f.userId));
    expect(intent).toMatchObject({ operation: "delete_event", expectedEtag: "remote-v2", status: "pending" });
    expect(remoteRequest.mock.calls.every((call) => call[2] === undefined)).toBe(true);
    remoteRequest.mockResolvedValueOnce(undefined);
    await processCalendarMutationQueue(1, f.userId, intent.id);
    expect(remoteRequest).toHaveBeenLastCalledWith(f.userId, expect.any(String), { method: "DELETE", headers: { "If-Match": "remote-v2" } });
    expect((await readEvent(f.event.id)).recoveryRequired).toBe(false);
  });
  it("rolls back event, block, reminder and intent together when creating fails in the transaction", async () => {
    const f = await fixture();
    await expect(getDb().transaction(async (tx) => { await enqueueTimeBlockInTransaction(tx, f.userId, f.calendar, f.input); throw new Error("forced rollback"); })).rejects.toThrow("forced rollback");
    for (const table of [externalEvents, timeBlocks, calendarMutationQueue, notificationJobs]) expect(await getDb().select().from(table).where(eq(table.userId, f.userId))).toEqual([]);
    expect(remoteRequest).not.toHaveBeenCalled();
  });
  it("rolls back a delete without losing its event, block or reminder lease/revision", async () => {
    const f = await syncedFixture(); const originalJob = await reminder(f.block.id);
    await expect(getDb().transaction(async (tx) => { await enqueueCalendarIntent(tx, f.userId, f.calendar, "delete_event", null, f.event.id, "v1"); throw new Error("delete rollback"); })).rejects.toThrow("delete rollback");
    expect(await readEvent(f.event.id)).toMatchObject({ deletedAt: null, title: "원격 원본", syncState: "synced" });
    expect(await getDb().select().from(timeBlocks).where(eq(timeBlocks.id, f.block.id))).toHaveLength(1);
    expect(await reminder(f.block.id)).toEqual(originalJob);
    expect(await getDb().select().from(calendarMutationQueue).where(eq(calendarMutationQueue.userId, f.userId))).toEqual([]);
  });
  it("reuses the stable Google create ID after 503 and confirms a 409 duplicate without duplicating local state", async () => {
    const f = await fixture();
    remoteRequest.mockRejectedValueOnce(new GoogleCalendarApiError(503, "unavailable"));
    const first = await createTimeBlock(f.userId, f.input);
    expect(first.queued).toBe(true);
    const queued = await readIntent(first.queueId);
    expect(queued).toMatchObject({ status: "pending", attempts: 1 });
    const stableId = (queued.payload as CalendarEventInput).googleEventId!;
    expect(stableId).toMatch(/^[a-f0-9]{32}$/);
    remoteRequest.mockRejectedValueOnce(new GoogleCalendarApiError(409, "duplicate"));
    remoteRequest.mockResolvedValueOnce(remoteEvent(first.event, { etag: "created", summary: (queued.payload as CalendarEventInput).summary, extendedProperties: (queued.payload as CalendarEventInput).extendedProperties }));
    // The queue checks eligibility with the database clock; host/container
    // clock skew must not turn this explicitly due retry into a future job.
    await getDb().update(calendarMutationQueue).set({ availableAt: sql`now()` }).where(eq(calendarMutationQueue.id, queued.id));
    expect(await processCalendarMutationQueue(1, f.userId, queued.id)).toEqual([{ id: queued.id, status: "completed" }]);
    const posts = remoteRequest.mock.calls.filter((call) => call[2]?.method === "POST");
    expect(posts).toHaveLength(2); expect(JSON.parse(posts[0][2].body).id).toBe(stableId); expect(JSON.parse(posts[1][2].body).id).toBe(stableId);
    expect(await getDb().select().from(externalEvents).where(eq(externalEvents.userId, f.userId))).toHaveLength(1);
    expect(await getDb().select().from(timeBlocks).where(eq(timeBlocks.userId, f.userId))).toHaveLength(1);
    expect(await readIntent(queued.id)).toMatchObject({ status: "succeeded", processingToken: null });
  });
  it("treats a duplicate stable ID with different content as a conflict, then reapplies as a conditional update", async () => {
    const f = await fixture(); const queued = await queueCreate(f);
    const oldRemote = remoteEvent(queued.event, { summary: "앞서 저장된 원격 내용", etag: "remote-v3" });
    remoteRequest.mockRejectedValueOnce(new GoogleCalendarApiError(409, "duplicate")).mockResolvedValueOnce(oldRemote);
    expect(await processCalendarMutationQueue(1, f.userId, queued.intent.id)).toEqual([{ id: queued.intent.id, status: "failed" }]);
    const conflicted = await readIntent(queued.intent.id);
    expect(conflicted.status).toBe("conflict"); expect((await readEvent(queued.event.id)).title).toBe(queued.event.title);
    expect(await retryFailedCalendarMutations(f.userId)).toEqual([]);
    remoteRequest.mockResolvedValueOnce(oldRemote);
    expect(await resolveCalendarIntent(f.userId, queued.intent.id, { action: "reapply", remoteEtag: "remote-v3", expectedUpdatedAt: conflicted.updatedAt.toISOString() })).toMatchObject({ resolved: true, queued: true });
    expect(await readIntent(queued.intent.id)).toMatchObject({ operation: "update_event", status: "pending", expectedEtag: "remote-v3", payload: expect.objectContaining({ summary: queued.event.title }) });
    remoteRequest.mockResolvedValueOnce(remoteEvent(queued.event, { extendedProperties: (queued.intent.payload as CalendarEventInput).extendedProperties }));
    expect(await processCalendarMutationQueue(1, f.userId, queued.intent.id)).toEqual([{ id: queued.intent.id, status: "completed" }]);
    expect(remoteRequest.mock.calls.at(-1)?.[2]).toMatchObject({ method: "PATCH", headers: { "If-Match": "remote-v3" } });
  });
  it("restores a canceled delete's block and reminder after removing its blocking intent status", async () => {
    const f = await syncedFixture();
    const queued = await getDb().transaction((tx) => enqueueCalendarIntent(tx, f.userId, f.calendar, "delete_event", null, f.event.id, "v1"));
    expect(await getDb().select().from(timeBlocks).where(eq(timeBlocks.id, f.block.id))).toEqual([]);
    expect((await reminder(f.block.id)).status).toBe("canceled");
    remoteRequest.mockResolvedValueOnce(remoteEvent(f.event, { extendedProperties: { private: { lifeOsTaskId: f.task.id, lifeOsTimeBlockId: f.block.id } } }));
    expect(await resolveCalendarIntent(f.userId, queued.intent.id, { action: "cancel" })).toMatchObject({ queued: false, resolved: true });
    expect((await readIntent(queued.intent.id)).status).toBe("canceled");
    expect((await getDb().select().from(timeBlocks).where(eq(timeBlocks.id, f.block.id)))[0]).toMatchObject({ syncState: "synced", startsAt: f.block.startsAt });
    expect((await reminder(f.block.id)).status).toBe("pending");
  });
  it("rejects a recovery result after its calendar lease has been replaced", async () => {
    const f = await syncedFixture(); const queued = await getDb().transaction((tx) => enqueueCalendarIntent(tx, f.userId, f.calendar, "update_event", eventInput(f), f.event.id, "v1"));
    await getDb().update(calendarMutationQueue).set({ status: "conflict", attempts: 1 }).where(eq(calendarMutationQueue.id, queued.intent.id));
    let release!: (event: GoogleCalendarEvent) => void;
    remoteRequest.mockReturnValueOnce(new Promise<GoogleCalendarEvent>((resolve) => { release = resolve; }));
    const resolving = resolveCalendarIntent(f.userId, queued.intent.id, { action: "cancel" });
    // Attach the rejection assertion before releasing the controlled remote response.
    const rejected = expect(resolving).rejects.toMatchObject({ code: "CALENDAR_BUSY" });
    try {
      await vi.waitFor(() => expect(remoteRequest).toHaveBeenCalledOnce(), { timeout: 5000 });
      await getDb().update(externalCalendars).set({ operationLeaseToken: randomUUID(), operationLeaseUntil: addMinutes(new Date(), 10) }).where(eq(externalCalendars.id, f.calendar.id));
      release(remoteEvent(f.event)); await rejected;
      expect((await readEvent(f.event.id)).title).toBe("로컬 다음 변경");
      expect((await readIntent(queued.intent.id)).status).toBe("conflict");
    } finally { release?.(remoteEvent(f.event)); await Promise.allSettled([resolving]); }
  });
  it("coalesces pending creates and updates into one durable intent with the latest desired time", async () => {
    const f = await fixture(); const created = await queueCreate(f);
    const startsAt = addMinutes(f.input.startsAt, 20); const endsAt = addMinutes(f.input.endsAt, 20);
    const changed = await updateCalendarEvent(f.userId, created.event.id, { summary: "최신 생성 내용", startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(), timeZone: "Asia/Seoul", expectedEtag: "pending", extendedProperties: (created.intent.payload as CalendarEventInput).extendedProperties });
    expect(changed.queueId).toBe(created.intent.id); expect(changed.queued).toBe(true);
    expect(await readIntent(created.intent.id)).toMatchObject({ operation: "create_event", payload: expect.objectContaining({ summary: "최신 생성 내용" }) });
    const [block] = await getDb().select().from(timeBlocks).where(eq(timeBlocks.id, created.timeBlockId));
    expect(block.startsAt).toEqual(startsAt); expect((await reminder(block.id)).scheduledAt).toEqual(addMinutes(startsAt, -10));
    const update = await syncedFixture();
    const first = await getDb().transaction((tx) => enqueueCalendarIntent(tx, update.userId, update.calendar, "update_event", eventInput(update), update.event.id, "v1"));
    const next = await updateCalendarEvent(update.userId, update.event.id, { ...eventInput(update, "두번째 수정"), expectedEtag: "v1" });
    expect(next.queueId).toBe(first.intent.id); expect(await readIntent(first.intent.id)).toMatchObject({ operation: "update_event", payload: expect.objectContaining({ summary: "두번째 수정" }) });
    expect(remoteRequest).not.toHaveBeenCalled();
  });
  it("keeps 412 conflict out of generic retry and cancels reminder jobs until explicit resolution", async () => {
    const f = await syncedFixture(); remoteRequest.mockRejectedValueOnce(new GoogleCalendarApiError(412, "conditionNotMet"));
    await expect(updateCalendarEvent(f.userId, f.event.id, { ...eventInput(f), expectedEtag: "v1" })).rejects.toMatchObject({ status: 409, code: "ETAG_CONFLICT" });
    const [intent] = await getDb().select().from(calendarMutationQueue).where(eq(calendarMutationQueue.userId, f.userId));
    expect(intent.status).toBe("conflict"); expect((await readEvent(f.event.id)).title).toBe("로컬 다음 변경");
    expect((await reminder(f.block.id)).status).toBe("canceled");
    expect(await retryFailedCalendarMutations(f.userId)).toEqual([]);
    expect((await readIntent(intent.id)).status).toBe("conflict");
  });
  it.each(["pending", "paused", "conflict"])("preserves desired %s state while full sync stores the remote comparison snapshot", async (status) => {
    const f = await syncedFixture(); const queued = await getDb().transaction((tx) => enqueueCalendarIntent(tx, f.userId, f.calendar, "update_event", eventInput(f), f.event.id, "v1"));
    await getDb().update(calendarMutationQueue).set({ status }).where(eq(calendarMutationQueue.id, queued.intent.id));
    remoteRequest.mockResolvedValueOnce({ items: [remoteEvent(f.event, { summary: "원격의 별도 수정" })], nextSyncToken: "fresh" });
    await syncCalendar(f.userId, f.calendar.id, true);
    expect(await readEvent(f.event.id)).toMatchObject({ title: "로컬 다음 변경", startsAt: addMinutes(f.event.startsAt, 15), remoteSnapshot: expect.objectContaining({ summary: "원격의 별도 수정" }) });
    expect((await getDb().select().from(timeBlocks).where(eq(timeBlocks.id, f.block.id)))[0].startsAt).toEqual(addMinutes(f.event.startsAt, 15));
    remoteRequest.mockResolvedValueOnce({ items: [], nextSyncToken: "next" }); await syncCalendar(f.userId, f.calendar.id, true);
    expect((await readEvent(f.event.id)).deletedAt).toBeNull(); expect((await readIntent(queued.intent.id)).status).toBe(status);
  });
  it("rejects edits and cancellations while an intent is processing", async () => {
    const f = await fixture(); const queued = await queueCreate(f);
    await getDb().update(calendarMutationQueue).set({ status: "processing", processingToken: randomUUID(), processingStartedAt: new Date() }).where(eq(calendarMutationQueue.id, queued.intent.id));
    await expect(updateCalendarEvent(f.userId, queued.event.id, { summary: "거절할 수정", startsAt: f.input.startsAt.toISOString(), endsAt: f.input.endsAt.toISOString(), expectedEtag: "pending" })).rejects.toMatchObject({ code: "CALENDAR_BUSY" });
    for (const action of ["edit", "cancel"] as const) await expect(resolveCalendarIntent(f.userId, queued.intent.id, { action })).rejects.toMatchObject({ code: "CALENDAR_BUSY" });
    expect((await readIntent(queued.intent.id)).status).toBe("processing"); expect((await readEvent(queued.event.id)).title).toBe(queued.event.title); expect(remoteRequest).not.toHaveBeenCalled();
  });
  it.each(["claim", "calendar lease"])("fences a late remote result after its %s is replaced", async (mode) => {
    const f = await fixture(); const queued = await queueCreate(f);
    let release!: (event: GoogleCalendarEvent) => void;
    remoteRequest.mockReturnValueOnce(new Promise<GoogleCalendarEvent>((resolve) => { release = resolve; }));
    const processing = processCalendarMutationQueue(1, f.userId, queued.intent.id); const replacementToken = randomUUID();
    try {
      await vi.waitFor(() => expect(remoteRequest).toHaveBeenCalledOnce(), { timeout: 5000 });
      await getDb().update(externalEvents).set({ title: "새 소유자의 내용" }).where(eq(externalEvents.id, queued.event.id));
      if (mode === "claim") await getDb().update(calendarMutationQueue).set({ processingToken: replacementToken }).where(eq(calendarMutationQueue.id, queued.intent.id));
      else await getDb().update(externalCalendars).set({ operationLeaseToken: replacementToken, operationLeaseUntil: addMinutes(new Date(), 10) }).where(eq(externalCalendars.id, f.calendar.id));
      release(remoteEvent(queued.event, { summary: "뒤늦은 원격 결과" }));
      expect(await processing).toEqual([{ id: queued.intent.id, status: "superseded" }]);
      expect(await readEvent(queued.event.id)).toMatchObject({ title: "새 소유자의 내용", etag: null });
      if (mode === "claim") expect((await readIntent(queued.intent.id)).processingToken).toBe(replacementToken);
      else expect((await getDb().select().from(externalCalendars).where(eq(externalCalendars.id, f.calendar.id)))[0].operationLeaseToken).toBe(replacementToken);
    } finally { release?.(remoteEvent(queued.event)); await Promise.allSettled([processing]); }
  });
  it("cancels a remote-deleted conflict without sending another write", async () => {
    const f = await syncedFixture(); const queued = await getDb().transaction((tx) => enqueueCalendarIntent(tx, f.userId, f.calendar, "update_event", eventInput(f), f.event.id, "v1"));
    await getDb().update(calendarMutationQueue).set({ status: "conflict", attempts: 1 }).where(eq(calendarMutationQueue.id, queued.intent.id));
    remoteRequest.mockRejectedValueOnce(new GoogleCalendarApiError(404, "notFound"));
    expect(await resolveCalendarIntent(f.userId, queued.intent.id, { action: "cancel" })).toMatchObject({ resolved: true, queued: false });
    expect((await readIntent(queued.intent.id)).status).toBe("canceled"); expect((await readEvent(f.event.id)).deletedAt).not.toBeNull();
    expect(await getDb().select().from(timeBlocks).where(eq(timeBlocks.id, f.block.id))).toEqual([]); expect((await reminder(f.block.id)).status).toBe("canceled");
    expect(remoteRequest).toHaveBeenCalledOnce(); expect(remoteRequest.mock.calls[0][2]).toBeUndefined();
  });
  it("fails unsupported operations without falling through to a remote delete", async () => {
    const f = await fixture(); const queued = await queueCreate(f);
    await getDb().update(calendarMutationQueue).set({ operation: "unsupported-operation" }).where(eq(calendarMutationQueue.id, queued.intent.id));
    expect(await processCalendarMutationQueue(1, f.userId, queued.intent.id)).toEqual([{ id: queued.intent.id, status: "failed" }]);
    expect((await readIntent(queued.intent.id)).lastError).toContain("Unsupported"); expect(remoteRequest).not.toHaveBeenCalled();
  });
  it.each(["paused", "orphan"])("suppresses existing reminders for %s recovered schedules", async (state) => {
    const f = await syncedFixture(); expect((await reminder(f.block.id)).status).toBe("pending");
    if (state === "paused") await getDb().insert(calendarMutationQueue).values({ userId: f.userId, externalCalendarId: f.calendar.id, externalEventId: f.event.id, operation: "update_event", status: "paused", payload: eventInput(f) });
    else await getDb().update(externalEvents).set({ recoveryRequired: true }).where(eq(externalEvents.id, f.event.id));
    await getDb().transaction((tx) => syncTimeBlockReminderJobInTransaction(tx, f.block));
    expect((await reminder(f.block.id)).status).toBe("canceled");
    expect(await getDb().select().from(notificationJobs).where(and(eq(notificationJobs.userId, f.userId), eq(notificationJobs.status, "pending")))).toEqual([]);
  });
});
