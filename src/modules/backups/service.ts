import "server-only";

import { put } from "@vercel/blob";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { getDb } from "@/db/client";
import {
  areas,
  availableItems,
  backups,
  blobAssets,
  cardSyncs,
  collectionRecords,
  collections,
  documents,
  externalCalendars,
  externalEvents,
  games,
  ledgerEntries,
  ledgerSettings,
  projects,
  sideProjects,
  tags,
  taskSeries,
  taskTags,
  tasks,
  timeBlocks,
  users,
} from "@/db/schema";
import { decryptSecret, encryptSecret, sha256 } from "@/lib/crypto";
import { requireEnv } from "@/lib/env";

const backupEnvelopeSchema = z.object({
  version: z.literal(1),
  exportedAt: z.string().datetime(),
  userId: z.string().uuid(),
  timeZone: z.string(),
  data: z.record(z.string(), z.array(z.unknown())),
});

export async function buildBackupEnvelope(userId: string) {
  const db = getDb();
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) throw new Error("Backup user not found.");
  const [
    areaRows,
    projectRows,
    taskRows,
    seriesRows,
    tagRows,
    taskTagRows,
    timeBlockRows,
    calendarRows,
    eventRows,
    ledgerEntryRows,
    ledgerSettingRows,
    cardSyncRows,
    availableRows,
    gameRows,
    documentRows,
    collectionRows,
    collectionRecordRows,
    assetRows,
    sideProjectRows,
  ] = await Promise.all([
    db.select().from(areas).where(eq(areas.userId, userId)),
    db.select().from(projects).where(eq(projects.userId, userId)),
    db.select().from(tasks).where(eq(tasks.userId, userId)),
    db.select().from(taskSeries).where(eq(taskSeries.userId, userId)),
    db.select().from(tags).where(eq(tags.userId, userId)),
    db
      .select({ taskId: taskTags.taskId, tagId: taskTags.tagId })
      .from(taskTags)
      .innerJoin(tasks, eq(taskTags.taskId, tasks.id))
      .where(eq(tasks.userId, userId)),
    db.select().from(timeBlocks).where(eq(timeBlocks.userId, userId)),
    db.select().from(externalCalendars).where(eq(externalCalendars.userId, userId)),
    db.select().from(externalEvents).where(eq(externalEvents.userId, userId)),
    db.select().from(ledgerEntries).where(eq(ledgerEntries.userId, userId)),
    db.select().from(ledgerSettings).where(eq(ledgerSettings.userId, userId)),
    db.select().from(cardSyncs).where(eq(cardSyncs.userId, userId)),
    db.select().from(availableItems).where(eq(availableItems.userId, userId)),
    db.select().from(games).where(eq(games.userId, userId)),
    db.select().from(documents).where(eq(documents.userId, userId)),
    db.select().from(collections).where(eq(collections.userId, userId)),
    db.select().from(collectionRecords).where(eq(collectionRecords.userId, userId)),
    db.select().from(blobAssets).where(eq(blobAssets.userId, userId)),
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
      taskSeries: seriesRows,
      tags: tagRows,
      taskTags: taskTagRows,
      timeBlocks: timeBlockRows,
      externalCalendars: calendarRows,
      externalEvents: eventRows,
      ledgerEntries: ledgerEntryRows,
      ledgerSettings: ledgerSettingRows,
      cardSyncs: cardSyncRows,
      availableItems: availableRows,
      games: gameRows,
      documents: documentRows,
      collections: collectionRows,
      collectionRecords: collectionRecordRows,
      blobAssets: assetRows,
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
  const plaintext = decryptSecret(ciphertext, "BACKUP_ENCRYPTION_KEY");
  const envelope = backupEnvelopeSchema.parse(JSON.parse(plaintext));
  if (expectedUserId && envelope.userId !== expectedUserId) {
    throw new Error("Backup belongs to a different Life OS user.");
  }
  return {
    valid: true as const,
    version: envelope.version,
    exportedAt: envelope.exportedAt,
    recordCounts: Object.fromEntries(
      Object.entries(envelope.data).map(([name, records]) => [name, records.length]),
    ),
  };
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
