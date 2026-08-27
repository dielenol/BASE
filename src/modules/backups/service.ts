import "server-only";

import { MAX_TODAY_DIGEST_SCHEDULES } from "@life-os/notification-core";
import { put } from "@vercel/blob";
import { desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { getDb } from "@/db/client";
import {
  areas,
  availableItems,
  backups,
  blobAssets,
  calendarMutationQueue,
  calendarSyncChannels,
  cardSyncs,
  creditCards,
  collectionRecords,
  collections,
  customEmojis,
  documents,
  externalCalendars,
  externalEvents,
  games,
  ledgerClassificationHistory,
  ledgerDuplicateCandidates,
  ledgerEntries,
  ledgerImportTombstones,
  ledgerSettings,
  notificationJobs,
  notificationPreferences,
  notionImports,
  projects,
  sideProjects,
  tags,
  taskSeries,
  taskTags,
  tasks,
  timeBlocks,
  todayDigestSchedules,
  users,
  weeklyReviews,
} from "@/db/schema";
import { decryptSecret, encryptSecret, sha256 } from "@/lib/crypto";
import { requireEnv } from "@/lib/env";
import { PublicHttpError } from "@/lib/errors";
import { ensureNotificationDefaultsAndSchedulesInTransaction } from "@/modules/notifications/repository";

const backupEnvelopeSchema = z.object({
  version: z.literal(1),
  exportedAt: z.string().datetime(),
  userId: z.string().uuid(),
  timeZone: z.string(),
  data: z.record(z.string(), z.array(z.unknown())),
});

const restoreDatasetNames = [
  "areas",
  "projects",
  "tasks",
  "weeklyReviews",
  "taskSeries",
  "tags",
  "taskTags",
  "timeBlocks",
  "notificationPreferences",
  "todayDigestSchedules",
  "externalCalendars",
  "externalEvents",
  "creditCards",
  "ledgerEntries",
  "ledgerSettings",
  "cardSyncs",
  "ledgerImportTombstones",
  "ledgerDuplicateCandidates",
  "ledgerClassificationHistory",
  "availableItems",
  "games",
  "documents",
  "collections",
  "collectionRecords",
  "notionImports",
  "blobAssets",
  "customEmojis",
  "sideProjects",
] as const;

type BackupEnvelope = z.infer<typeof backupEnvelopeSchema>;
type RestoreDatasetName = (typeof restoreDatasetNames)[number];

export async function buildBackupEnvelope(userId: string) {
  const db = getDb();
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) throw new Error("Backup user not found.");
  const [
    areaRows,
    projectRows,
    taskRows,
    weeklyReviewRows,
    seriesRows,
    tagRows,
    taskTagRows,
    timeBlockRows,
    notificationPreferenceRows,
    todayDigestScheduleRows,
    calendarRows,
    eventRows,
    creditCardRows,
    ledgerEntryRows,
    ledgerSettingRows,
    cardSyncRows,
    ledgerImportTombstoneRows,
    ledgerDuplicateCandidateRows,
    ledgerClassificationHistoryRows,
    availableRows,
    gameRows,
    documentRows,
    collectionRows,
    collectionRecordRows,
    notionImportRows,
    assetRows,
    customEmojiRows,
    sideProjectRows,
  ] = await Promise.all([
    db.select().from(areas).where(eq(areas.userId, userId)),
    db.select().from(projects).where(eq(projects.userId, userId)),
    db.select().from(tasks).where(eq(tasks.userId, userId)),
    db.select().from(weeklyReviews).where(eq(weeklyReviews.userId, userId)),
    db.select().from(taskSeries).where(eq(taskSeries.userId, userId)),
    db.select().from(tags).where(eq(tags.userId, userId)),
    db
      .select({ taskId: taskTags.taskId, tagId: taskTags.tagId })
      .from(taskTags)
      .innerJoin(tasks, eq(taskTags.taskId, tasks.id))
      .where(eq(tasks.userId, userId)),
    db.select().from(timeBlocks).where(eq(timeBlocks.userId, userId)),
    db.select().from(notificationPreferences).where(eq(notificationPreferences.userId, userId)),
    db.select().from(todayDigestSchedules).where(eq(todayDigestSchedules.userId, userId)),
    db.select().from(externalCalendars).where(eq(externalCalendars.userId, userId)),
    db.select().from(externalEvents).where(eq(externalEvents.userId, userId)),
    db.select().from(creditCards).where(eq(creditCards.userId, userId)),
    db.select().from(ledgerEntries).where(eq(ledgerEntries.userId, userId)),
    db.select().from(ledgerSettings).where(eq(ledgerSettings.userId, userId)),
    db.select().from(cardSyncs).where(eq(cardSyncs.userId, userId)),
    db.select().from(ledgerImportTombstones).where(eq(ledgerImportTombstones.userId, userId)),
    db.select().from(ledgerDuplicateCandidates).where(eq(ledgerDuplicateCandidates.userId, userId)),
    db.select().from(ledgerClassificationHistory).where(eq(ledgerClassificationHistory.userId, userId)),
    db.select().from(availableItems).where(eq(availableItems.userId, userId)),
    db.select().from(games).where(eq(games.userId, userId)),
    db.select().from(documents).where(eq(documents.userId, userId)),
    db.select().from(collections).where(eq(collections.userId, userId)),
    db.select().from(collectionRecords).where(eq(collectionRecords.userId, userId)),
    db.select().from(notionImports).where(eq(notionImports.userId, userId)),
    db.select().from(blobAssets).where(eq(blobAssets.userId, userId)),
    db.select().from(customEmojis).where(eq(customEmojis.userId, userId)),
    db.select().from(sideProjects).where(eq(sideProjects.userId, userId)),
  ]);

  return {
    version: 1 as const,
    exportedAt: new Date().toISOString(),
    userId,
    timeZone: user.timeZone,
    data: {
      areas: areaRows,
      projects: projectRows,
      tasks: taskRows,
      weeklyReviews: weeklyReviewRows,
      taskSeries: seriesRows,
      tags: tagRows,
      taskTags: taskTagRows,
      timeBlocks: timeBlockRows,
      notificationPreferences: notificationPreferenceRows,
      todayDigestSchedules: todayDigestScheduleRows,
      externalCalendars: calendarRows,
      externalEvents: eventRows,
      creditCards: creditCardRows,
      ledgerEntries: ledgerEntryRows,
      ledgerSettings: ledgerSettingRows,
      cardSyncs: cardSyncRows,
      ledgerImportTombstones: ledgerImportTombstoneRows,
      ledgerDuplicateCandidates: ledgerDuplicateCandidateRows,
      ledgerClassificationHistory: ledgerClassificationHistoryRows,
      availableItems: availableRows,
      games: gameRows,
      documents: documentRows,
      collections: collectionRows,
      collectionRecords: collectionRecordRows,
      notionImports: notionImportRows,
      blobAssets: assetRows,
      customEmojis: customEmojiRows,
      sideProjects: sideProjectRows,
    },
  };
}

export async function runEncryptedBackup(userId: string) {
  const envelope = await buildBackupEnvelope(userId);
  const plaintext = JSON.stringify(envelope);
  const ciphertext = encryptSecret(plaintext, "BACKUP_ENCRYPTION_KEY");
  const stamp = envelope.exportedAt.replace(/[:.]/g, "-");
  const pathname = `backups/${userId}/${stamp}.json.enc`;
  const blob = await put(pathname, ciphertext, {
    access: "private",
    addRandomSuffix: false,
    contentType: "application/octet-stream",
    token: requireEnv("BLOB_READ_WRITE_TOKEN"),
  });
  const verified = verifyEncryptedBackup(ciphertext, userId);
  const recordCounts = Object.fromEntries(
    Object.entries(envelope.data).map(([name, records]) => [name, records.length]),
  );
  const [record] = await getDb()
    .insert(backups)
    .values({
      userId,
      pathname: blob.pathname,
      sha256: sha256(ciphertext),
      byteLength: Buffer.byteLength(ciphertext),
      recordCounts,
      verifiedAt: verified.valid ? new Date() : null,
    })
    .returning();
  return record;
}

export function verifyEncryptedBackup(ciphertext: string, expectedUserId?: string) {
  const envelope = parseBackupEnvelope(ciphertext, expectedUserId);
  return {
    valid: true as const,
    version: envelope.version,
    exportedAt: envelope.exportedAt,
    recordCounts: Object.fromEntries(
      Object.entries(envelope.data).map(([name, records]) => [name, records.length]),
    ),
  };
}

export function listBackups(userId: string, limit = 10) {
  return getDb()
    .select()
    .from(backups)
    .where(eq(backups.userId, userId))
    .orderBy(desc(backups.createdAt))
    .limit(limit);
}

export async function previewBackupRestore(userId: string, ciphertext: string) {
  const envelope = parseBackupEnvelope(ciphertext, userId);
  const current = await buildBackupEnvelope(userId);
  const changes = Object.fromEntries(
    restoreDatasetNames.map((name) => [
      name,
      compareRows(
        name,
        current.data[name] ?? [],
        shouldPreserveCurrentDataset(name, envelope)
          ? current.data[name] ?? []
          : envelope.data[name] ?? [],
      ),
    ]),
  ) as Record<RestoreDatasetName, { create: number; update: number; delete: number; unchanged: number }>;
  return {
    valid: true as const,
    sha256: sha256(ciphertext),
    exportedAt: envelope.exportedAt,
    timeZone: envelope.timeZone,
    changes,
    totals: Object.values(changes).reduce(
      (total, item) => ({
        create: total.create + item.create,
        update: total.update + item.update,
        delete: total.delete + item.delete,
        unchanged: total.unchanged + item.unchanged,
      }),
      { create: 0, update: 0, delete: 0, unchanged: 0 },
    ),
  };
}

function shouldPreserveCurrentDataset(
  name: RestoreDatasetName,
  envelope: BackupEnvelope,
) {
  if (name === "weeklyReviews") {
    return !Object.hasOwn(envelope.data, name);
  }
  return (
    (name === "notificationPreferences" || name === "todayDigestSchedules")
    && !Object.hasOwn(envelope.data, name)
    && !Object.hasOwn(envelope.data, "notificationPreferences")
  );
}

export async function restoreEncryptedBackup(
  userId: string,
  ciphertext: string,
  expectedSha256: string,
) {
  const actualSha256 = sha256(ciphertext);
  if (actualSha256 !== expectedSha256) {
    throw new PublicHttpError(
      409,
      "BACKUP_FILE_CHANGED",
      "미리보기와 다른 백업 파일입니다. 다시 미리보기를 실행하세요.",
    );
  }
  const envelope = parseBackupEnvelope(ciphertext, userId);
  const restoresNotificationPreferences = Object.hasOwn(
    envelope.data,
    "notificationPreferences",
  );
  const restoresTodayDigestSchedules = Object.hasOwn(
    envelope.data,
    "todayDigestSchedules",
  );
  const restoresWeeklyReviews = Object.hasOwn(envelope.data, "weeklyReviews");
  const restored = await getDb().transaction(async (tx) => {
    const ownedTasks = await tx.select({ id: tasks.id }).from(tasks).where(eq(tasks.userId, userId));
    await tx.delete(notificationJobs).where(eq(notificationJobs.userId, userId));
    if (restoresTodayDigestSchedules || restoresNotificationPreferences) {
      await tx
        .delete(todayDigestSchedules)
        .where(eq(todayDigestSchedules.userId, userId));
    }
    if (restoresNotificationPreferences) {
      await tx.delete(notificationPreferences).where(eq(notificationPreferences.userId, userId));
    }
    await tx.delete(calendarMutationQueue).where(eq(calendarMutationQueue.userId, userId));
    await tx.delete(calendarSyncChannels).where(eq(calendarSyncChannels.userId, userId));
    await tx.delete(timeBlocks).where(eq(timeBlocks.userId, userId));
    await tx.delete(externalEvents).where(eq(externalEvents.userId, userId));
    await tx.delete(externalCalendars).where(eq(externalCalendars.userId, userId));
    if (ownedTasks.length > 0) {
      await tx.delete(taskTags).where(inArray(taskTags.taskId, ownedTasks.map((task) => task.id)));
    }
    await tx.delete(tasks).where(eq(tasks.userId, userId));
    if (restoresWeeklyReviews) {
      await tx.delete(weeklyReviews).where(eq(weeklyReviews.userId, userId));
    }
    await tx.delete(projects).where(eq(projects.userId, userId));
    await tx.delete(taskSeries).where(eq(taskSeries.userId, userId));
    await tx.delete(tags).where(eq(tags.userId, userId));
    await tx.delete(areas).where(eq(areas.userId, userId));
    await tx.delete(collectionRecords).where(eq(collectionRecords.userId, userId));
    await tx.delete(documents).where(eq(documents.userId, userId));
    await tx.delete(collections).where(eq(collections.userId, userId));
    await tx.delete(notionImports).where(eq(notionImports.userId, userId));
    await tx.delete(games).where(eq(games.userId, userId));
    await tx.delete(customEmojis).where(eq(customEmojis.userId, userId));
    await tx.delete(blobAssets).where(eq(blobAssets.userId, userId));
    await tx.delete(ledgerDuplicateCandidates).where(eq(ledgerDuplicateCandidates.userId, userId));
    await tx.delete(ledgerClassificationHistory).where(eq(ledgerClassificationHistory.userId, userId));
    await tx.delete(ledgerImportTombstones).where(eq(ledgerImportTombstones.userId, userId));
    await tx.delete(ledgerEntries).where(eq(ledgerEntries.userId, userId));
    await tx.delete(ledgerSettings).where(eq(ledgerSettings.userId, userId));
    await tx.delete(cardSyncs).where(eq(cardSyncs.userId, userId));
    await tx.delete(availableItems).where(eq(availableItems.userId, userId));
    await tx.delete(creditCards).where(eq(creditCards.userId, userId));
    await tx.delete(sideProjects).where(eq(sideProjects.userId, userId));

    const areaRows = restoreRows<typeof areas.$inferInsert>(envelope, "areas");
    const projectRows = restoreRows<typeof projects.$inferInsert>(envelope, "projects");
    const seriesRows = restoreRows<typeof taskSeries.$inferInsert>(envelope, "taskSeries");
    const taskRows = restoreRows<typeof tasks.$inferInsert>(envelope, "tasks");
    const weeklyReviewRows = restoreRows<typeof weeklyReviews.$inferInsert>(
      envelope,
      "weeklyReviews",
    );
    const tagRows = restoreRows<typeof tags.$inferInsert>(envelope, "tags");
    const taskTagRows = restoreRows<typeof taskTags.$inferInsert>(envelope, "taskTags");
    const calendarRows = restoreRows<typeof externalCalendars.$inferInsert>(envelope, "externalCalendars").map((calendar) => ({
      ...calendar,
      syncToken: null,
      syncState: "pending" as const,
      syncError: null,
    }));
    const eventRows = restoreRows<typeof externalEvents.$inferInsert>(envelope, "externalEvents");
    const timeBlockRows = restoreRows<typeof timeBlocks.$inferInsert>(envelope, "timeBlocks");
    const notificationPreferenceRows = restoreRows<typeof notificationPreferences.$inferInsert>(
      envelope,
      "notificationPreferences",
    );
    const todayDigestScheduleRows = restoreRows<typeof todayDigestSchedules.$inferInsert>(
      envelope,
      "todayDigestSchedules",
    );
    const creditCardRows = restoreRows<typeof creditCards.$inferInsert>(envelope, "creditCards");
    const ledgerEntryRows = restoreRows<typeof ledgerEntries.$inferInsert>(envelope, "ledgerEntries");
    const ledgerSettingRows = restoreRows<typeof ledgerSettings.$inferInsert>(envelope, "ledgerSettings");
    const cardSyncRows = restoreRows<typeof cardSyncs.$inferInsert>(envelope, "cardSyncs");
    const ledgerImportTombstoneRows = restoreRows<typeof ledgerImportTombstones.$inferInsert>(envelope, "ledgerImportTombstones");
    const ledgerDuplicateCandidateRows = restoreRows<typeof ledgerDuplicateCandidates.$inferInsert>(envelope, "ledgerDuplicateCandidates");
    const ledgerClassificationHistoryRows = restoreRows<typeof ledgerClassificationHistory.$inferInsert>(envelope, "ledgerClassificationHistory");
    const availableRows = restoreRows<typeof availableItems.$inferInsert>(envelope, "availableItems");
    const gameRows = restoreRows<typeof games.$inferInsert>(envelope, "games");
    const documentRows = restoreRows<typeof documents.$inferInsert>(envelope, "documents");
    const collectionRows = restoreRows<typeof collections.$inferInsert>(envelope, "collections");
    const recordRows = restoreRows<typeof collectionRecords.$inferInsert>(envelope, "collectionRecords");
    const importRows = restoreRows<typeof notionImports.$inferInsert>(envelope, "notionImports");
    const assetRows = restoreRows<typeof blobAssets.$inferInsert>(envelope, "blobAssets");
    const customEmojiRows = restoreRows<typeof customEmojis.$inferInsert>(envelope, "customEmojis");
    const sideProjectRows = restoreRows<typeof sideProjects.$inferInsert>(envelope, "sideProjects");

    if (areaRows.length) await tx.insert(areas).values(areaRows);
    if (projectRows.length) await tx.insert(projects).values(projectRows);
    if (seriesRows.length) await tx.insert(taskSeries).values(seriesRows);
    if (taskRows.length) await tx.insert(tasks).values(taskRows);
    if (restoresWeeklyReviews && weeklyReviewRows.length) {
      await tx.insert(weeklyReviews).values(weeklyReviewRows);
    }
    if (tagRows.length) await tx.insert(tags).values(tagRows);
    if (taskTagRows.length) await tx.insert(taskTags).values(taskTagRows);
    if (calendarRows.length) await tx.insert(externalCalendars).values(calendarRows);
    if (eventRows.length) await tx.insert(externalEvents).values(eventRows);
    if (timeBlockRows.length) await tx.insert(timeBlocks).values(timeBlockRows);
    if (notificationPreferenceRows.length) {
      await tx.insert(notificationPreferences).values(notificationPreferenceRows);
    }
    if (todayDigestScheduleRows.length) {
      await tx.insert(todayDigestSchedules).values(todayDigestScheduleRows);
    }
    if (creditCardRows.length) await tx.insert(creditCards).values(creditCardRows);
    if (ledgerEntryRows.length) await tx.insert(ledgerEntries).values(ledgerEntryRows);
    if (ledgerSettingRows.length) await tx.insert(ledgerSettings).values(ledgerSettingRows);
    if (cardSyncRows.length) await tx.insert(cardSyncs).values(cardSyncRows);
    if (ledgerImportTombstoneRows.length) await tx.insert(ledgerImportTombstones).values(ledgerImportTombstoneRows);
    if (ledgerDuplicateCandidateRows.length) await tx.insert(ledgerDuplicateCandidates).values(ledgerDuplicateCandidateRows);
    if (ledgerClassificationHistoryRows.length) await tx.insert(ledgerClassificationHistory).values(ledgerClassificationHistoryRows);
    if (availableRows.length) await tx.insert(availableItems).values(availableRows);
    if (gameRows.length) await tx.insert(games).values(gameRows);
    if (documentRows.length) await tx.insert(documents).values(documentRows);
    if (collectionRows.length) await tx.insert(collections).values(collectionRows);
    if (recordRows.length) await tx.insert(collectionRecords).values(recordRows);
    if (importRows.length) await tx.insert(notionImports).values(importRows);
    if (assetRows.length) await tx.insert(blobAssets).values(assetRows);
    if (customEmojiRows.length) await tx.insert(customEmojis).values(customEmojiRows);
    if (sideProjectRows.length) await tx.insert(sideProjects).values(sideProjectRows);
    await tx
      .update(users)
      .set({ timeZone: envelope.timeZone, updatedAt: new Date() })
      .where(eq(users.id, userId));
    await ensureNotificationDefaultsAndSchedulesInTransaction(tx, userId, new Date(), {
      createDigestScheduleWhenMissing:
        restoresNotificationPreferences && !restoresTodayDigestSchedules,
    });
    return Object.fromEntries(
      restoreDatasetNames.map((name) => [name, (envelope.data[name] ?? []).length]),
    );
  });
  return {
    restored,
    calendarResyncRequired: (envelope.data.externalCalendars ?? []).length,
  };
}

function parseBackupEnvelope(ciphertext: string, expectedUserId?: string) {
  let envelope: BackupEnvelope;
  try {
    const plaintext = decryptSecret(ciphertext, "BACKUP_ENCRYPTION_KEY");
    envelope = backupEnvelopeSchema.parse(JSON.parse(plaintext));
  } catch (error) {
    if (error instanceof PublicHttpError) throw error;
    throw new PublicHttpError(400, "INVALID_BACKUP", "암호가 맞지 않거나 손상된 백업 파일입니다.");
  }
  if (expectedUserId && envelope.userId !== expectedUserId) {
    throw new PublicHttpError(403, "BACKUP_USER_MISMATCH", "다른 사용자의 백업은 복원할 수 없습니다.");
  }
  try {
    new Intl.DateTimeFormat("en", { timeZone: envelope.timeZone });
  } catch {
    throw new PublicHttpError(400, "INVALID_BACKUP_TIME_ZONE", "백업의 시간대가 유효하지 않습니다.");
  }
  assertBackupOwnership(envelope);
  assertBackupRelations(envelope);
  return envelope;
}

function assertBackupOwnership(envelope: BackupEnvelope) {
  for (const name of restoreDatasetNames) {
    if (name === "taskTags") continue;
    for (const value of envelope.data[name] ?? []) {
      const record = asRecord(value, name);
      if (record.userId !== envelope.userId) {
        throw new PublicHttpError(
          403,
          "BACKUP_ROW_OWNER_MISMATCH",
          `${name} 데이터의 사용자 소유권이 일치하지 않습니다.`,
        );
      }
    }
  }
}

function assertBackupRelations(envelope: BackupEnvelope) {
  const ids = Object.fromEntries(
    restoreDatasetNames.map((name) => [
      name,
      new Set(
        (envelope.data[name] ?? [])
          .map((value) => asRecord(value, name).id)
          .filter((value): value is string => typeof value === "string"),
      ),
    ]),
  ) as Record<RestoreDatasetName, Set<string>>;
  const rows = <T extends RestoreDatasetName>(name: T) =>
    (envelope.data[name] ?? []).map((value) => asRecord(value, name));
  if (rows("todayDigestSchedules").length > MAX_TODAY_DIGEST_SCHEDULES) {
    throw new PublicHttpError(
      400,
      "INVALID_BACKUP_NOTIFICATION_SCHEDULE_LIMIT",
      `Today 요약 시각은 최대 ${MAX_TODAY_DIGEST_SCHEDULES}개까지 복원할 수 있습니다.`,
    );
  }
  const reference = (
    dataset: RestoreDatasetName,
    record: Record<string, unknown>,
    field: string,
    target: RestoreDatasetName,
  ) => {
    const value = record[field];
    if (value !== null && value !== undefined && (typeof value !== "string" || !ids[target].has(value))) {
      throw new PublicHttpError(
        400,
        "INVALID_BACKUP_RELATION",
        `${dataset}.${field} 관계가 백업 범위를 벗어납니다.`,
      );
    }
  };

  for (const record of rows("projects")) reference("projects", record, "areaId", "areas");
  for (const record of rows("tasks")) {
    reference("tasks", record, "areaId", "areas");
    reference("tasks", record, "projectId", "projects");
    reference("tasks", record, "parentTaskId", "tasks");
    reference("tasks", record, "seriesId", "taskSeries");
  }
  for (const record of rows("taskTags")) {
    reference("taskTags", record, "taskId", "tasks");
    reference("taskTags", record, "tagId", "tags");
  }
  for (const record of rows("externalEvents")) {
    reference("externalEvents", record, "externalCalendarId", "externalCalendars");
  }
  for (const record of rows("timeBlocks")) {
    reference("timeBlocks", record, "taskId", "tasks");
    reference("timeBlocks", record, "externalCalendarId", "externalCalendars");
    reference("timeBlocks", record, "externalEventId", "externalEvents");
  }
  for (const record of rows("ledgerEntries")) {
    reference("ledgerEntries", record, "creditCardId", "creditCards");
  }
  for (const record of rows("availableItems")) {
    reference("availableItems", record, "creditCardId", "creditCards");
  }
  for (const record of rows("documents")) {
    reference("documents", record, "gameId", "games");
    reference("documents", record, "parentId", "documents");
  }
  for (const record of rows("collections")) reference("collections", record, "gameId", "games");
  for (const record of rows("collectionRecords")) {
    reference("collectionRecords", record, "collectionId", "collections");
  }
  for (const record of rows("customEmojis")) {
    reference("customEmojis", record, "assetId", "blobAssets");
  }
}

function compareRows(
  name: RestoreDatasetName,
  currentRows: unknown[],
  backupRows: unknown[],
) {
  const current = new Map(
    currentRows.map((value, index) => [rowKey(name, asRecord(value, name), index), value]),
  );
  const backup = new Map(
    backupRows.map((value, index) => [rowKey(name, asRecord(value, name), index), value]),
  );
  let create = 0;
  let update = 0;
  let unchanged = 0;
  for (const [key, value] of backup) {
    if (!current.has(key)) create += 1;
    else if (canonicalValue(current.get(key)) === canonicalValue(value)) unchanged += 1;
    else update += 1;
  }
  let deleted = 0;
  for (const key of current.keys()) if (!backup.has(key)) deleted += 1;
  return { create, update, delete: deleted, unchanged };
}

function rowKey(
  name: RestoreDatasetName,
  record: Record<string, unknown>,
  index: number,
) {
  if (name === "taskTags") return `${record.taskId}:${record.tagId}`;
  if (name === "ledgerSettings") return `${record.userId}:${record.key}`;
  if (name === "notificationPreferences") return `${record.userId}:${record.kind}`;
  if (typeof record.id === "string") return record.id;
  return `${name}:${index}:${canonicalValue(record)}`;
}

function canonicalValue(value: unknown) {
  return JSON.stringify(value);
}

function restoreRows<T>(envelope: BackupEnvelope, name: RestoreDatasetName) {
  return (envelope.data[name] ?? []).map((value) => {
    const record = asRecord(value, name);
    return Object.fromEntries(
      Object.entries(record).map(([key, item]) => {
        if (key.endsWith("At") && typeof item === "string") {
          const date = new Date(item);
          if (Number.isNaN(date.getTime())) {
            throw new PublicHttpError(400, "INVALID_BACKUP_DATE", `${name}.${key} 날짜가 유효하지 않습니다.`);
          }
          return [key, date];
        }
        return [key, item];
      }),
    ) as T;
  });
}

function asRecord(value: unknown, dataset: string) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new PublicHttpError(400, "INVALID_BACKUP_ROW", `${dataset} 데이터 형식이 잘못되었습니다.`);
  }
  return value as Record<string, unknown>;
}

export async function runAllBackups() {
  const userRows = await getDb().select({ id: users.id }).from(users);
  const results = [];
  for (const user of userRows) {
    try {
      const result = await runEncryptedBackup(user.id);
      results.push({ userId: user.id, backupId: result.id, verified: Boolean(result.verifiedAt) });
    } catch {
      results.push({ userId: user.id, error: true });
    }
  }
  return results;
}
