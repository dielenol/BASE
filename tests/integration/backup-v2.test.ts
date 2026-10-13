import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { getDb, getPool } from "@/db/client";
import { areas, calendarMutationQueue, externalCalendars, externalEvents, goalProjects, goals, habitTargets, habits, planningApplications, projects, taskCreationRequests, taskSeries, tasks, timeBlocks, users } from "@/db/schema";
import { encryptSecret } from "@/lib/crypto";
import { syncCalendar } from "@/modules/calendar/sync";
import { buildBackupEnvelope, previewBackupRestore, restoreEncryptedBackup, verifyEncryptedBackup } from "@/modules/backups/service";

const { remoteRequest } = vi.hoisted(() => ({ remoteRequest: vi.fn() }));
vi.mock("@/modules/calendar/google-client", () => ({ googleCalendarRequest: remoteRequest, calendarPath: (calendarId: string, suffix = "") => `/calendars/${encodeURIComponent(calendarId)}${suffix}` }));
afterEach(() => vi.resetAllMocks());

const owners: string[] = [];
afterAll(async () => { for (const id of owners) await getDb().delete(users).where(eq(users.id, id)); await getPool().end(); });
async function owner() {
  const [row] = await getDb().insert(users).values({ email: `backup-v2-${randomUUID()}@life-os.local`, timeZone: "Asia/Seoul" }).returning();
  owners.push(row.id); return row.id;
}
const encrypted = (envelope: unknown) => encryptSecret(JSON.stringify(envelope), "BACKUP_ENCRYPTION_KEY");
async function calendarFixture(userId: string) {
  const [calendar] = await getDb().insert(externalCalendars).values({
    userId, googleCalendarId: `backup-v2-${randomUUID()}`, name: "변경 복구", accessRole: "owner", syncToken: "old-token", syncState: "synced", lastFullSyncAt: new Date(), lastSyncedAt: new Date(), operationLeaseToken: randomUUID(), operationLeaseUntil: new Date(Date.now() - 60_000),
  }).returning();
  const [task] = await getDb().insert(tasks).values({ userId, title: "복구할 시간 배치", status: "active" }).returning();
  const [event] = await getDb().insert(externalEvents).values({
    userId, externalCalendarId: calendar.id, googleEventId: `pending-${randomUUID()}`, title: "로컬 변경 제목", startsAt: new Date("2026-10-13T03:00:00Z"), endsAt: new Date("2026-10-13T04:00:00Z"), syncState: "pending", remoteSnapshot: { title: "원격 이전 제목" },
  }).returning();
  const [block] = await getDb().insert(timeBlocks).values({ userId, taskId: task.id, externalCalendarId: calendar.id, externalEventId: event.id, startsAt: event.startsAt, endsAt: event.endsAt, timeZone: "Asia/Seoul" }).returning();
  const [intent] = await getDb().insert(calendarMutationQueue).values({
    userId, externalCalendarId: calendar.id, externalEventId: event.id, operation: "create_event", status: "pending", attempts: 3, lastError: "runtime detail", expectedEtag: "etag", rollbackBlocks: [{ ...block }],
    payload: { googleEventId: event.googleEventId, summary: event.title, startsAt: event.startsAt.toISOString(), endsAt: event.endsAt.toISOString(), timeZone: "Asia/Seoul", accessToken: "must-not-export", extendedProperties: { private: { lifeOsTaskId: task.id, lifeOsTimeBlockId: block.id, secret: "must-not-export" } } },
  }).returning();
  return { calendar, task, event, block, intent };
}

describe("backup v2 recovery", () => {
  it("exports typed intent fields and restores pending creates paused with leases reset", async () => {
    const userId = await owner();
    const fixture = await calendarFixture(userId);
    await getDb().update(calendarMutationQueue).set({ status: "processing", processingToken: randomUUID(), processingStartedAt: new Date() }).where(eq(calendarMutationQueue.id, fixture.intent.id));
    const envelope = await buildBackupEnvelope(userId);
    expect(envelope.version).toBe(2);
    expect(envelope.data.calendarMutationQueue).toHaveLength(1);
    const saved = envelope.data.calendarMutationQueue[0];
    expect(saved).not.toHaveProperty("processingToken");
    expect(saved).not.toHaveProperty("processingStartedAt");
    expect(saved).not.toHaveProperty("attempts");
    expect(saved).not.toHaveProperty("lastError");
    expect(saved).not.toHaveProperty("status");
    expect(saved).not.toHaveProperty("payload.accessToken");
    expect(saved).not.toHaveProperty("payload.extendedProperties.private.secret");
    const ciphertext = encrypted(envelope);
    await getDb().update(calendarMutationQueue).set({ status: "pending", processingToken: null, processingStartedAt: null }).where(eq(calendarMutationQueue.id, fixture.intent.id));
    const preview = await previewBackupRestore(userId, ciphertext);
    const result = await restoreEncryptedBackup(userId, ciphertext, preview.sha256, preview.currentRevision);
    expect(result.pausedCalendarIntents).toBe(1);
    const [intent] = await getDb().select().from(calendarMutationQueue).where(eq(calendarMutationQueue.id, fixture.intent.id));
    expect(intent).toMatchObject({ status: "paused", attempts: 0, processingToken: null, processingStartedAt: null, completedAt: null });
    const [calendar] = await getDb().select().from(externalCalendars).where(eq(externalCalendars.id, fixture.calendar.id));
    expect(calendar).toMatchObject({ syncToken: null, syncState: "pending", lastFullSyncAt: null, lastSyncedAt: null, operationLeaseToken: null, operationLeaseUntil: null });
    const [event] = await getDb().select().from(externalEvents).where(eq(externalEvents.id, fixture.event.id));
    expect(event).toMatchObject({ title: "로컬 변경 제목", remoteSnapshot: { title: "원격 이전 제목" }, recoveryRequired: false });
  });
  it.each(["processing", "stale processing", "calendar lease"])("rejects restore during %s before replacing any data", async (mode) => {
    const userId = await owner(); const fixture = await calendarFixture(userId);
    const ciphertext = encrypted(await buildBackupEnvelope(userId));
    await getDb().update(tasks).set({ title: "현재 데이터를 보존" }).where(eq(tasks.id, fixture.task.id));
    if (mode === "calendar lease") {
      await getDb().update(externalCalendars).set({ operationLeaseToken: randomUUID(), operationLeaseUntil: new Date(Date.now() + 60_000) }).where(eq(externalCalendars.id, fixture.calendar.id));
    } else {
      await getDb().update(calendarMutationQueue).set({ status: "processing", processingToken: randomUUID(), processingStartedAt: new Date(Date.now() - (mode === "stale processing" ? 30 * 60_000 : 0)) }).where(eq(calendarMutationQueue.id, fixture.intent.id));
    }
    const preview = await previewBackupRestore(userId, ciphertext);
    const beforeCalendar = (await getDb().select().from(externalCalendars).where(eq(externalCalendars.id, fixture.calendar.id)))[0];
    const beforeIntent = (await getDb().select().from(calendarMutationQueue).where(eq(calendarMutationQueue.id, fixture.intent.id)))[0];
    await expect(restoreEncryptedBackup(userId, ciphertext, preview.sha256, preview.currentRevision)).rejects.toMatchObject({ status: 409, code: "BACKUP_CALENDAR_BUSY" });
    expect((await getDb().select().from(tasks).where(eq(tasks.id, fixture.task.id)))[0].title).toBe("현재 데이터를 보존");
    expect((await getDb().select().from(externalCalendars).where(eq(externalCalendars.id, fixture.calendar.id)))[0]).toEqual(beforeCalendar);
    expect((await getDb().select().from(calendarMutationQueue).where(eq(calendarMutationQueue.id, fixture.intent.id)))[0]).toEqual(beforeIntent);
    expect(remoteRequest).not.toHaveBeenCalled();
  });
  it("does not block restore for another user's processing claim and active lease", async () => {
    const userId = await owner(); const fixture = await calendarFixture(userId);
    const otherUserId = await owner(); const other = await calendarFixture(otherUserId);
    await getDb().update(calendarMutationQueue).set({ status: "processing", processingToken: randomUUID(), processingStartedAt: new Date() }).where(eq(calendarMutationQueue.id, other.intent.id));
    await getDb().update(externalCalendars).set({ operationLeaseToken: randomUUID(), operationLeaseUntil: new Date(Date.now() + 60_000) }).where(eq(externalCalendars.id, other.calendar.id));
    const otherCalendar = (await getDb().select().from(externalCalendars).where(eq(externalCalendars.id, other.calendar.id)))[0];
    const otherIntent = (await getDb().select().from(calendarMutationQueue).where(eq(calendarMutationQueue.id, other.intent.id)))[0];
    const ciphertext = encrypted(await buildBackupEnvelope(userId)); const preview = await previewBackupRestore(userId, ciphertext);
    expect(await restoreEncryptedBackup(userId, ciphertext, preview.sha256, preview.currentRevision)).toMatchObject({ pausedCalendarIntents: 1 });
    expect((await getDb().select().from(calendarMutationQueue).where(eq(calendarMutationQueue.id, fixture.intent.id)))[0].status).toBe("paused");
    expect((await getDb().select().from(externalCalendars).where(eq(externalCalendars.id, other.calendar.id)))[0]).toEqual(otherCalendar);
    expect((await getDb().select().from(calendarMutationQueue).where(eq(calendarMutationQueue.id, other.intent.id)))[0]).toEqual(otherIntent);
  });
  it("preserves legacy orphan local snapshots and flags them for manual recovery", async () => {
    const userId = await owner(); const fixture = await calendarFixture(userId);
    const envelope = JSON.parse(JSON.stringify(await buildBackupEnvelope(userId))) as { version: number; data: Record<string, unknown[]> };
    envelope.version = 1; delete envelope.data.calendarMutationQueue;
    const ciphertext = encrypted(envelope); const preview = await previewBackupRestore(userId, ciphertext);
    expect(preview.calendarRecovery.orphanEventCount).toBe(1);
    await restoreEncryptedBackup(userId, ciphertext, preview.sha256, preview.currentRevision);
    const [event] = await getDb().select().from(externalEvents).where(eq(externalEvents.id, fixture.event.id));
    expect(event).toMatchObject({ title: "로컬 변경 제목", recoveryRequired: true, syncState: "pending" });
    expect(await getDb().select().from(calendarMutationQueue).where(eq(calendarMutationQueue.userId, userId))).toEqual([]);
  });
  it("protects an intentless v1 delete tombstone from resurrection during full sync", async () => {
    const userId = await owner(); const fixture = await calendarFixture(userId);
    const deletedAt = new Date();
    await getDb().update(externalEvents).set({ syncState: "deleted", deletedAt }).where(eq(externalEvents.id, fixture.event.id));
    await getDb().update(calendarMutationQueue).set({ operation: "delete_event", payload: {}, status: "pending" }).where(eq(calendarMutationQueue.id, fixture.intent.id));
    await getDb().delete(timeBlocks).where(eq(timeBlocks.id, fixture.block.id));
    const envelope = JSON.parse(JSON.stringify(await buildBackupEnvelope(userId))) as { version: number; data: Record<string, unknown[]> };
    envelope.version = 1; delete envelope.data.calendarMutationQueue;
    const ciphertext = encrypted(envelope); const preview = await previewBackupRestore(userId, ciphertext);
    expect(preview.calendarRecovery.orphanEventCount).toBe(1);
    await restoreEncryptedBackup(userId, ciphertext, preview.sha256, preview.currentRevision);
    expect((await getDb().select().from(externalEvents).where(eq(externalEvents.id, fixture.event.id)))[0])
      .toMatchObject({ recoveryRequired: true, deletedAt, title: fixture.event.title });
    remoteRequest.mockResolvedValueOnce({ items: [{
      id: fixture.event.googleEventId, etag: "still-remote", summary: "원격에 남아 있는 일정", status: "confirmed",
      start: { dateTime: fixture.event.startsAt.toISOString() }, end: { dateTime: fixture.event.endsAt.toISOString() },
    }], nextSyncToken: "after-restore" });
    await syncCalendar(userId, fixture.calendar.id, true);
    expect((await getDb().select().from(externalEvents).where(eq(externalEvents.id, fixture.event.id)))[0])
      .toMatchObject({ recoveryRequired: true, deletedAt, title: fixture.event.title, remoteSnapshot: expect.objectContaining({ summary: "원격에 남아 있는 일정" }) });
    expect(await getDb().select().from(timeBlocks).where(eq(timeBlocks.userId, userId))).toEqual([]);
  });
  it("keeps a completed v2 delete tombstone out of orphan recovery", async () => {
    const userId = await owner(); const fixture = await calendarFixture(userId);
    const deletedAt = new Date();
    await getDb().update(externalEvents).set({ syncState: "deleted", deletedAt }).where(eq(externalEvents.id, fixture.event.id));
    await getDb().update(calendarMutationQueue).set({ operation: "delete_event", payload: {}, status: "succeeded", completedAt: deletedAt }).where(eq(calendarMutationQueue.id, fixture.intent.id));
    await getDb().delete(timeBlocks).where(eq(timeBlocks.id, fixture.block.id));
    const envelope = await buildBackupEnvelope(userId);
    expect(envelope.version).toBe(2); expect(envelope.data.calendarMutationQueue).toEqual([]);
    const ciphertext = encrypted(envelope); const preview = await previewBackupRestore(userId, ciphertext);
    expect(preview.calendarRecovery.orphanEventCount).toBe(0);
    await restoreEncryptedBackup(userId, ciphertext, preview.sha256, preview.currentRevision);
    expect((await getDb().select().from(externalEvents).where(eq(externalEvents.id, fixture.event.id)))[0])
      .toMatchObject({ recoveryRequired: false, deletedAt, syncState: "deleted" });
  });
  it("rejects stale previews on task edits or day-window changes without replacing current data", async () => {
    const userId = await owner(); const fixture = await calendarFixture(userId);
    const ciphertext = encrypted(await buildBackupEnvelope(userId)); const preview = await previewBackupRestore(userId, ciphertext);
    await getDb().update(tasks).set({ title: "미리보기 이후 편집" }).where(eq(tasks.id, fixture.task.id));
    await expect(restoreEncryptedBackup(userId, ciphertext, preview.sha256, preview.currentRevision)).rejects.toMatchObject({ status: 409, code: "BACKUP_PREVIEW_STALE" });
    expect((await getDb().select().from(tasks).where(eq(tasks.id, fixture.task.id)))[0].title).toBe("미리보기 이후 편집");
    const second = await previewBackupRestore(userId, ciphertext);
    await getDb().update(users).set({ dayEndTime: "21:15" }).where(eq(users.id, userId));
    await expect(restoreEncryptedBackup(userId, ciphertext, second.sha256, second.currentRevision)).rejects.toMatchObject({ code: "BACKUP_PREVIEW_STALE" });
  });
  it("includes queue runtime changes in preview revision and excludes exportedAt churn", async () => {
    const userId = await owner(); const fixture = await calendarFixture(userId);
    const ciphertext = encrypted(await buildBackupEnvelope(userId));
    const first = await previewBackupRestore(userId, ciphertext); const second = await previewBackupRestore(userId, ciphertext);
    expect(second.currentRevision).toBe(first.currentRevision);
    await getDb().update(calendarMutationQueue).set({ status: "paused" }).where(eq(calendarMutationQueue.id, fixture.intent.id));
    await expect(restoreEncryptedBackup(userId, ciphertext, first.sha256, first.currentRevision)).rejects.toMatchObject({ code: "BACKUP_PREVIEW_STALE" });
  });
  it("rejects foreign rollback ownership and relations before writes", async () => {
    const userId = await owner(); await calendarFixture(userId);
    const envelope = JSON.parse(JSON.stringify(await buildBackupEnvelope(userId))) as { data: { calendarMutationQueue: Array<{ rollbackBlocks: Array<{ userId: string; taskId: string }> }> } };
    envelope.data.calendarMutationQueue[0].rollbackBlocks[0].userId = randomUUID();
    expect(() => verifyEncryptedBackup(encrypted(envelope), userId)).toThrow("소유권");
    envelope.data.calendarMutationQueue[0].rollbackBlocks[0].userId = userId;
    envelope.data.calendarMutationQueue[0].rollbackBlocks[0].taskId = randomUUID();
    expect(() => verifyEncryptedBackup(encrypted(envelope), userId)).toThrow("백업 범위");
  });
  it("round-trips goals, project links, habits, targets and durable request receipts", async () => {
    const userId = await owner(); const fixture = await calendarFixture(userId);
    const [area] = await getDb().insert(areas).values({ userId, name: "성장" }).returning();
    const [project] = await getDb().insert(projects).values({ userId, areaId: area.id, name: "연결 프로젝트" }).returning();
    const [goal] = await getDb().insert(goals).values({ userId, areaId: area.id, title: "목표", progressPercent: 25 }).returning();
    await getDb().insert(goalProjects).values({ goalId: goal.id, projectId: project.id });
    const [series] = await getDb().insert(taskSeries).values({ userId, title: "습관 반복", rrule: "FREQ=DAILY", timeZone: "Asia/Seoul", startsAt: new Date(), taskTemplate: {} }).returning();
    const [habit] = await getDb().insert(habits).values({ userId, seriesId: series.id, goalId: goal.id }).returning();
    await getDb().insert(habitTargets).values({ userId, habitId: habit.id, weekStart: "2026-10-12", targetDays: 3 });
    const receiptId = randomUUID(); await getDb().insert(taskCreationRequests).values({ userId, clientRequestId: receiptId, inputHash: "a".repeat(64), taskId: fixture.task.id, result: { id: fixture.task.id, title: fixture.task.title } });
    await getDb().insert(planningApplications).values({ userId, requestId: randomUUID(), inputHash: "b".repeat(64), result: { timeBlockIds: [fixture.block.id] } });
    const envelope = await buildBackupEnvelope(userId); const ciphertext = encrypted(envelope); const preview = await previewBackupRestore(userId, ciphertext);
    await restoreEncryptedBackup(userId, ciphertext, preview.sha256, preview.currentRevision);
    const restored = await buildBackupEnvelope(userId);
    for (const name of ["goals", "goalProjects", "habits", "habitTargets", "taskCreationRequests", "planningApplications"] as const) expect(restored.data[name]).toEqual(envelope.data[name]);
    const older = JSON.parse(JSON.stringify(envelope)) as { version: number; data: Record<string, unknown[]> }; older.version = 1;
    for (const name of ["goals", "goalProjects", "habits", "habitTargets", "taskCreationRequests", "planningApplications"]) delete older.data[name];
    const oldCiphertext = encrypted(older); const oldPreview = await previewBackupRestore(userId, oldCiphertext);
    expect(oldPreview.changes.goals.delete).toBe(1); expect(oldPreview.changes.habits.delete).toBe(1);
    await restoreEncryptedBackup(userId, oldCiphertext, oldPreview.sha256, oldPreview.currentRevision);
    expect(await getDb().select().from(goals).where(eq(goals.userId, userId))).toEqual([]);
    expect(await getDb().select().from(habits).where(eq(habits.userId, userId))).toEqual([]);
  });
});
