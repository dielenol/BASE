import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getDb, getPool } from "@/db/client";
import {
  areas,
  blobAssets,
  calendarSyncChannels,
  customEmojis,
  externalCalendars,
  projects,
  pushSubscriptions,
  tasks,
  users,
} from "@/db/schema";
import {
  buildBackupEnvelope,
  previewBackupRestore,
  restoreEncryptedBackup,
} from "@/modules/backups/service";
import { encryptSecret, sha256 } from "@/lib/crypto";

let ownerId: string;
let strangerId: string;

beforeAll(async () => {
  const rows = await getDb()
    .insert(users)
    .values([
      { email: `backup-owner-${randomUUID()}@life-os.local`, timeZone: "Asia/Seoul" },
      { email: `backup-stranger-${randomUUID()}@life-os.local`, timeZone: "Asia/Seoul" },
    ])
    .returning();
  ownerId = rows[0].id;
  strangerId = rows[1].id;
});

afterAll(async () => {
  await getDb().delete(users).where(eq(users.id, ownerId));
  await getDb().delete(users).where(eq(users.id, strangerId));
  await getPool().end();
});

describe("backup restore", () => {
  it("previews without writes, rejects another user and restores while resetting operational calendar state", async () => {
    const [area] = await getDb()
      .insert(areas)
      .values({ userId: ownerId, name: `백업 영역-${randomUUID()}` })
      .returning();
    const [project] = await getDb()
      .insert(projects)
      .values({ userId: ownerId, areaId: area.id, name: "백업 프로젝트" })
      .returning();
    const [task] = await getDb()
      .insert(tasks)
      .values({ userId: ownerId, areaId: area.id, projectId: project.id, title: "백업 시점 제목", status: "active" })
      .returning();
    const [calendar] = await getDb()
      .insert(externalCalendars)
      .values({
        userId: ownerId,
        googleCalendarId: `backup-${randomUUID()}`,
        name: "백업 캘린더",
        accessRole: "owner",
        syncToken: "old-sync-token",
        syncState: "synced",
      })
      .returning();
    await getDb().insert(pushSubscriptions).values({
      userId: ownerId,
      endpoint: `https://push.example/${randomUUID()}`,
      p256dh: "key",
      auth: "auth",
    });
    const [emojiAsset] = await getDb()
      .insert(blobAssets)
      .values({
        userId: ownerId,
        pathname: `knowledge/${ownerId}/${randomUUID()}/backup-emoji.png`,
        contentType: "image/png",
        size: 4,
        downloadUrl: "https://example.invalid/backup-emoji",
      })
      .returning();
    const [customEmoji] = await getDb()
      .insert(customEmojis)
      .values({
        userId: ownerId,
        name: `backup_${randomUUID().slice(0, 8)}`,
        assetId: emojiAsset.id,
      })
      .returning();
    const envelope = await buildBackupEnvelope(ownerId);
    const ciphertext = encryptSecret(JSON.stringify(envelope), "BACKUP_ENCRYPTION_KEY");

    await getDb().delete(customEmojis).where(eq(customEmojis.id, customEmoji.id));
    await getDb().delete(blobAssets).where(eq(blobAssets.id, emojiAsset.id));
    await getDb().update(tasks).set({ title: "미리보기 전 변경" }).where(eq(tasks.id, task.id));
    await getDb().update(users).set({ timeZone: "UTC" }).where(eq(users.id, ownerId));
    await getDb().insert(calendarSyncChannels).values({
      userId: ownerId,
      externalCalendarId: calendar.id,
      channelId: randomUUID(),
      resourceId: randomUUID(),
      expiresAt: new Date(Date.now() + 24 * 60 * 60_000),
    });

    const preview = await previewBackupRestore(ownerId, ciphertext);
    expect(preview.changes.tasks.update).toBe(1);
    expect(preview.changes.customEmojis.create).toBe(1);
    expect((await getDb().select().from(tasks).where(eq(tasks.id, task.id)))[0].title).toBe("미리보기 전 변경");
    await expect(previewBackupRestore(strangerId, ciphertext)).rejects.toMatchObject({ status: 403 });
    await expect(restoreEncryptedBackup(ownerId, ciphertext, "0".repeat(64))).rejects.toMatchObject({ status: 409 });

    await restoreEncryptedBackup(ownerId, ciphertext, preview.sha256);
    expect((await getDb().select().from(tasks).where(eq(tasks.id, task.id)))[0].title).toBe("백업 시점 제목");
    expect((await getDb().select().from(users).where(eq(users.id, ownerId)))[0].timeZone).toBe("Asia/Seoul");
    expect(await getDb().select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, ownerId))).toHaveLength(1);
    expect(await getDb().select().from(calendarSyncChannels).where(eq(calendarSyncChannels.userId, ownerId))).toHaveLength(0);
    expect(
      await getDb().select().from(customEmojis).where(eq(customEmojis.id, customEmoji.id)),
    ).toHaveLength(1);
    expect((await getDb().select().from(externalCalendars).where(eq(externalCalendars.id, calendar.id)))[0]).toMatchObject({ syncToken: null, syncState: "pending" });
  });

  it("rolls back every deletion when restored data fails inside the transaction", async () => {
    const [currentTask] = await getDb().select().from(tasks).where(eq(tasks.userId, ownerId)).limit(1);
    const envelope = JSON.parse(JSON.stringify(await buildBackupEnvelope(ownerId))) as {
      data: { tasks: Array<Record<string, unknown>> };
    };
    envelope.data.tasks[0].status = "not-a-task-status";
    const ciphertext = encryptSecret(JSON.stringify(envelope), "BACKUP_ENCRYPTION_KEY");

    await expect(restoreEncryptedBackup(ownerId, ciphertext, sha256(ciphertext))).rejects.toBeTruthy();
    expect((await getDb().select().from(tasks).where(eq(tasks.id, currentTask.id)))[0]).toMatchObject({
      id: currentTask.id,
      title: currentTask.title,
    });
    expect(
      await getDb()
        .select()
        .from(externalCalendars)
        .where(and(eq(externalCalendars.userId, ownerId), eq(externalCalendars.name, "백업 캘린더"))),
    ).toHaveLength(1);
  });
});
