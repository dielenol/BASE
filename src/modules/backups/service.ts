import "server-only";

import { randomUUID } from "node:crypto";

import { MAX_TODAY_DIGEST_SCHEDULES } from "@life-os/notification-core";
import { put } from "@vercel/blob";
import { and, desc, eq, getTableColumns, getTableName, gt, inArray, sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { z } from "zod";
import { validateCareerBackup } from "@/modules/backups/career";
import { validateMonthlyReportBackup } from "@/modules/backups/monthly-reports";
import { validateScenarioBackup } from "@/modules/backups/scenarios";
import { preserveThinkingData, snapshotThinkingBackup, thinkingBackupTables, thinkingDatasetNames, validateThinkingBackup } from "@/modules/backups/thinking";

import { getDb } from "@/db/client";
import {
  careerProfiles, careerCases, careerResumes, careerResumeVersions, careerApplications, careerActivities, careerPublications, careerAssets,
  learningProfiles,
  learningDiagnosticAttempts,
  learningLessonProgress,
  learningLessonCheckAttempts,
  learningAssignmentInstances,
  learningSubmissions,
  learningStudySessions,
  learningCodingTestAttempts,
  learningWeeklyReviews,
  learningAiRuns,
  learningCareerStories,
  learningGlossaryReviews,
  learningCompetencyEvidence,
  learningCurriculumConditionActivations,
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
  knowledgeFavorites,
  knowledgeLinks,
  externalCalendars,
  externalEvents,
  games,
  ledgerClassificationHistory,
  ledgerDuplicateCandidates,
  ledgerEntries,
  ledgerImportTombstones,
  ledgerMonthlyReports,
  ledgerSettings,
  ledgerScenarioWorkspaces,
  notificationJobs,
  notificationJobDeliveries,
  notificationPreferences,
  notionImports,
  projects,
  sideProjects,
  tags,
  taskSeries,
  taskCreationRequests,
  goals,
  goalProjects,
  habits,
  habitTargets,
  planningApplications,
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
import { creditCardSchema, hyundaiCardImportAccountSchema } from "@/modules/ledger/schemas";
import { activeIntentStatuses, backupCalendarIntentSchema } from "@/modules/calendar/intent-schema";
import { dayWindowSchema } from "@/modules/settings/schemas";

type BackupTransaction = Parameters<
  Parameters<ReturnType<typeof getDb>["transaction"]>[0]
>[0];

/**
 * The extended query protocol encodes the bind parameter count in an Int16, so a single
 * INSERT can carry at most 65535 of them. Restores replay every column of every row, which
 * crosses that limit around 2,000 ledger entries — the same reason
 * `scripts/clone-production-data.ts` batches its inserts.
 */
const POSTGRES_BIND_PARAMETER_LIMIT = 65_535;
/** Half the hard limit, leaving room for the statement drizzle builds around the values. */
const INSERT_BIND_PARAMETER_BUDGET = Math.floor(POSTGRES_BIND_PARAMETER_LIMIT / 2);

/**
 * `tasks.parent_task_id` and `documents.parent_id` reference their own table and are not
 * deferrable, so referential integrity is checked at the end of each statement. One big
 * INSERT tolerates a child listed before its parent; batched INSERTs do not. Backups are
 * exported in heap order, so the rows have to be reordered parent-first before splitting.
 */
function sortParentsFirst<T extends { id?: string }>(rows: T[], parentKey: keyof T) {
  const byId = new Map<string, T>();
  for (const row of rows) {
    if (typeof row.id === "string") byId.set(row.id, row);
  }
  const ordered: T[] = [];
  const placed = new Set<T>();

  const visit = (row: T, seen: Set<T>) => {
    if (placed.has(row) || seen.has(row)) return;
    seen.add(row);
    const parentId = row[parentKey];
    const parent = typeof parentId === "string" ? byId.get(parentId) : undefined;
    if (parent) visit(parent, seen);
    if (placed.has(row)) return;
    placed.add(row);
    ordered.push(row);
  };

  for (const row of rows) visit(row, new Set());
  return ordered;
}

async function insertRowsInBatches<T extends PgTable>(
  tx: BackupTransaction,
  table: T,
  rows: T["$inferInsert"][],
) {
  if (rows.length === 0) return;
  const columnCount = Object.keys(getTableColumns(table)).length;
  const batchSize = Math.max(1, Math.floor(INSERT_BIND_PARAMETER_BUDGET / columnCount));

  for (let start = 0; start < rows.length; start += batchSize) {
    await tx.insert(table).values(rows.slice(start, start + batchSize));
  }
}

const backupEnvelopeSchema = z.object({
  version: z.union([z.literal(1), z.literal(2)]),
  exportedAt: z.string().datetime(),
  userId: z.string().uuid(),
  timeZone: z.string(),
  dayWindow: dayWindowSchema.optional(),
  data: z.record(z.string(), z.array(z.unknown())),
});

const careerDatasetNames = [
  "careerProfiles",
  "careerCases",
  "careerResumes",
  "careerResumeVersions",
  "careerApplications",
  "careerActivities",
  "careerPublications",
  "careerAssets",
] as const;

const learningDatasetNames = [
  "learningProfiles",
  "learningDiagnosticAttempts",
  "learningLessonProgress",
  "learningLessonCheckAttempts",
  "learningAssignmentInstances",
  "learningSubmissions",
  "learningStudySessions",
  "learningCodingTestAttempts",
  "learningWeeklyReviews",
  "learningAiRuns",
  "learningCareerStories",
  "learningGlossaryReviews",
  "learningCompetencyEvidence",
  "learningCurriculumConditionActivations",
] as const;

const restoreDatasetNames = [
  ...thinkingDatasetNames,
  ...learningDatasetNames,
  ...careerDatasetNames,
  "areas",
  "projects",
  "tasks",
  "weeklyReviews",
  "taskSeries",
  "taskCreationRequests",
  "goals",
  "goalProjects",
  "habits",
  "habitTargets",
  "planningApplications",
  "calendarMutationQueue",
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
  "ledgerScenarioWorkspaces",
  "ledgerMonthlyReports",
  "cardSyncs",
  "ledgerImportTombstones",
  "ledgerDuplicateCandidates",
  "ledgerClassificationHistory",
  "availableItems",
  "games",
  "documents",
  "knowledgeFavorites",
  "knowledgeLinks",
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
  // All related datasets must describe one committed state even while other
  // requests link transactions, documents or tasks during the export.
  return getDb().transaction((db) => buildBackupSnapshot(db, userId), { isolationLevel: "repeatable read", accessMode: "read only" });
}

async function buildBackupSnapshot(db: BackupTransaction, userId: string, includeRuntimeForRevision = false) {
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
    favoriteRows,
    knowledgeLinkRows,
    collectionRows,
    collectionRecordRows,
    notionImportRows,
    assetRows,
    customEmojiRows,
    sideProjectRows,
  ] = [
    await db.select().from(areas).where(eq(areas.userId, userId)),
    await db.select().from(projects).where(eq(projects.userId, userId)),
    await db.select().from(tasks).where(eq(tasks.userId, userId)),
    await db.select().from(weeklyReviews).where(eq(weeklyReviews.userId, userId)),
    await db.select().from(taskSeries).where(eq(taskSeries.userId, userId)),
    await db.select().from(tags).where(eq(tags.userId, userId)),
    await db
      .select({ taskId: taskTags.taskId, tagId: taskTags.tagId })
      .from(taskTags)
      .innerJoin(tasks, eq(taskTags.taskId, tasks.id))
      .where(eq(tasks.userId, userId)),
    await db.select().from(timeBlocks).where(eq(timeBlocks.userId, userId)),
    await db.select().from(notificationPreferences).where(eq(notificationPreferences.userId, userId)),
    await db.select().from(todayDigestSchedules).where(eq(todayDigestSchedules.userId, userId)),
    await db.select().from(externalCalendars).where(eq(externalCalendars.userId, userId)),
    await db.select().from(externalEvents).where(eq(externalEvents.userId, userId)),
    await db.select().from(creditCards).where(eq(creditCards.userId, userId)),
    await db.select().from(ledgerEntries).where(eq(ledgerEntries.userId, userId)),
    await db.select().from(ledgerSettings).where(eq(ledgerSettings.userId, userId)),
    await db.select().from(cardSyncs).where(eq(cardSyncs.userId, userId)),
    await db.select().from(ledgerImportTombstones).where(eq(ledgerImportTombstones.userId, userId)),
    await db.select().from(ledgerDuplicateCandidates).where(eq(ledgerDuplicateCandidates.userId, userId)),
    await db.select().from(ledgerClassificationHistory).where(eq(ledgerClassificationHistory.userId, userId)),
    await db.select().from(availableItems).where(eq(availableItems.userId, userId)),
    await db.select().from(games).where(eq(games.userId, userId)),
    await db.select().from(documents).where(eq(documents.userId, userId)),
    await db.select().from(knowledgeFavorites).where(eq(knowledgeFavorites.userId, userId)),
    await db.select().from(knowledgeLinks).where(eq(knowledgeLinks.userId, userId)),
    await db.select().from(collections).where(eq(collections.userId, userId)),
    await db.select().from(collectionRecords).where(eq(collectionRecords.userId, userId)),
    await db.select().from(notionImports).where(eq(notionImports.userId, userId)),
    await db.select().from(blobAssets).where(eq(blobAssets.userId, userId)),
    await db.select().from(customEmojis).where(eq(customEmojis.userId, userId)),
    await db.select().from(sideProjects).where(eq(sideProjects.userId, userId)),
  ] as const;

  const [
    learningProfilesRows,
    learningDiagnosticAttemptsRows,
    learningLessonProgressRows,
    learningLessonCheckAttemptsRows,
    learningAssignmentInstancesRows,
    learningSubmissionsRows,
    learningStudySessionsRows,
    learningCodingTestAttemptsRows,
    learningWeeklyReviewsRows,
    learningAiRunsRows,
    learningCareerStoriesRows,
    learningGlossaryReviewsRows,
    learningCompetencyEvidenceRows,
    learningCurriculumConditionActivationsRows,
  ] = [
    await db.select().from(learningProfiles).where(eq(learningProfiles.id, userId)),
    await db.select().from(learningDiagnosticAttempts).where(eq(learningDiagnosticAttempts.userId, userId)),
    await db.select().from(learningLessonProgress).where(eq(learningLessonProgress.userId, userId)),
    await db.select().from(learningLessonCheckAttempts).where(eq(learningLessonCheckAttempts.userId, userId)),
    await db.select().from(learningAssignmentInstances).where(eq(learningAssignmentInstances.userId, userId)),
    await db.select().from(learningSubmissions).where(eq(learningSubmissions.userId, userId)),
    await db.select().from(learningStudySessions).where(eq(learningStudySessions.userId, userId)),
    await db.select().from(learningCodingTestAttempts).where(eq(learningCodingTestAttempts.userId, userId)),
    await db.select().from(learningWeeklyReviews).where(eq(learningWeeklyReviews.userId, userId)),
    await db.select().from(learningAiRuns).where(eq(learningAiRuns.userId, userId)),
    await db.select().from(learningCareerStories).where(eq(learningCareerStories.userId, userId)),
    await db.select().from(learningGlossaryReviews).where(eq(learningGlossaryReviews.userId, userId)),
    await db.select().from(learningCompetencyEvidence).where(eq(learningCompetencyEvidence.userId, userId)),
    await db.select().from(learningCurriculumConditionActivations).where(eq(learningCurriculumConditionActivations.userId, userId)),
  ] as const;

  const receiptRows = await db.select().from(taskCreationRequests).where(eq(taskCreationRequests.userId, userId));
  const goalRows = await db.select().from(goals).where(eq(goals.userId, userId));
  const goalProjectRows = await db.select({ goalId: goalProjects.goalId, projectId: goalProjects.projectId }).from(goalProjects).innerJoin(goals, eq(goalProjects.goalId, goals.id)).where(eq(goals.userId, userId));
  const habitRows = await db.select().from(habits).where(eq(habits.userId, userId));
  const habitTargetRows = await db.select().from(habitTargets).where(eq(habitTargets.userId, userId));
  const planningRows = await db.select().from(planningApplications).where(eq(planningApplications.userId, userId));
  const intents = await db.select().from(calendarMutationQueue).where(eq(calendarMutationQueue.userId, userId));
  const intentRows = includeRuntimeForRevision ? [] : intents.filter((intent) => activeIntentStatuses.includes(intent.status)).map((intent) => backupCalendarIntentSchema.parse(intent));

  return {
    version: 2 as const,
    exportedAt: new Date().toISOString(),
    userId,
    timeZone: user.timeZone,
    dayWindow: { dayStartTime: user.dayStartTime, dayEndTime: user.dayEndTime },
    data: {
      ...await snapshotThinkingBackup(db, userId),
      careerProfiles: await db.select().from(careerProfiles).where(eq(careerProfiles.userId, userId)),
      careerCases: await db.select().from(careerCases).where(eq(careerCases.userId, userId)),
      careerResumes: await db.select().from(careerResumes).where(eq(careerResumes.userId, userId)),
      careerResumeVersions: await db.select().from(careerResumeVersions).where(eq(careerResumeVersions.userId, userId)),
      careerApplications: await db.select().from(careerApplications).where(eq(careerApplications.userId, userId)),
      careerActivities: await db.select().from(careerActivities).where(eq(careerActivities.userId, userId)),
      careerPublications: await db.select().from(careerPublications).where(eq(careerPublications.userId, userId)),
      careerAssets: await db.select().from(careerAssets).where(eq(careerAssets.userId, userId)),
      learningProfiles: learningProfilesRows,
      learningDiagnosticAttempts: learningDiagnosticAttemptsRows,
      learningLessonProgress: learningLessonProgressRows,
      learningLessonCheckAttempts: learningLessonCheckAttemptsRows,
      learningAssignmentInstances: learningAssignmentInstancesRows,
      learningSubmissions: learningSubmissionsRows,
      learningStudySessions: learningStudySessionsRows,
      learningCodingTestAttempts: learningCodingTestAttemptsRows,
      learningWeeklyReviews: learningWeeklyReviewsRows,
      learningAiRuns: learningAiRunsRows,
      learningCareerStories: learningCareerStoriesRows,
      learningGlossaryReviews: learningGlossaryReviewsRows,
      learningCompetencyEvidence: learningCompetencyEvidenceRows,
      learningCurriculumConditionActivations: learningCurriculumConditionActivationsRows,
      areas: areaRows,
      projects: projectRows,
      tasks: taskRows,
      weeklyReviews: weeklyReviewRows,
      taskSeries: seriesRows,
      taskCreationRequests: receiptRows,
      goals: goalRows,
      goalProjects: goalProjectRows,
      habits: habitRows,
      habitTargets: habitTargetRows,
      planningApplications: planningRows,
      calendarMutationQueue: includeRuntimeForRevision ? intents : intentRows,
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
      ledgerScenarioWorkspaces: await db.select().from(ledgerScenarioWorkspaces).where(eq(ledgerScenarioWorkspaces.userId, userId)),
      ledgerMonthlyReports: await db.select().from(ledgerMonthlyReports).where(eq(ledgerMonthlyReports.userId, userId)),
      cardSyncs: cardSyncRows,
      ledgerImportTombstones: ledgerImportTombstoneRows,
      ledgerDuplicateCandidates: ledgerDuplicateCandidateRows,
      ledgerClassificationHistory: ledgerClassificationHistoryRows,
      availableItems: availableRows,
      games: gameRows,
      documents: documentRows,
      knowledgeFavorites: favoriteRows,
      knowledgeLinks: knowledgeLinkRows,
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
  const current = await getDb().transaction((tx) => buildBackupSnapshot(tx, userId, true), { isolationLevel: "repeatable read", accessMode: "read only" });
  const merged = preserveThinkingData(envelope.data, current.data);
  const effectiveEnvelope = { ...envelope, data: merged.data };
  const changes = Object.fromEntries(
    restoreDatasetNames.map((name) => [
      name,
      compareRows(
        name,
        current.data[name] ?? [],
        (name === "knowledgeFavorites" || name === "knowledgeLinks") && !Object.hasOwn(envelope.data, name)
          ? retainedKnowledgeRows(current.data[name] ?? [], effectiveEnvelope)
          : shouldPreserveCurrentDataset(name, envelope)
          ? current.data[name] ?? []
          : effectiveEnvelope.data[name] ?? [],
      ),
    ]),
  ) as Record<RestoreDatasetName, { create: number; update: number; delete: number; unchanged: number }>;
  return {
    valid: true as const,
    sha256: sha256(ciphertext),
    currentRevision: currentBackupRevision(current, envelope),
    thinkingPreservation: merged.preservation,
    calendarRecovery: { pausedIntentCount: (envelope.data.calendarMutationQueue ?? []).length, orphanEventCount: orphanEventIds(envelope).size },
    exportedAt: envelope.exportedAt,
    timeZone: envelope.timeZone,
    dayWindow: envelope.dayWindow,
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
  if (name.startsWith("learning") || name.startsWith("career") || name === "weeklyReviews" || name === "ledgerScenarioWorkspaces" || name === "ledgerMonthlyReports") {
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
  expectedCurrentRevision?: string,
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
  const restoresLearning = Object.hasOwn(envelope.data, "learningProfiles");
  const restoresCareer = Object.hasOwn(envelope.data, "careerProfiles");
  const restoresScenarios = Object.hasOwn(envelope.data, "ledgerScenarioWorkspaces");
  const restoresMonthlyReports = Object.hasOwn(envelope.data, "ledgerMonthlyReports");
  const originalEnvelope = envelope;
  const restored = await getDb().transaction(async (tx) => {
    await tx.execute(sql`set local lock_timeout = '5s'`);
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`thinking:${userId}`}, 0))`);
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`ledger-recurring:${userId}`}, 0))`);
    // Restore is rare and replaces related rows across the application. Table
    // locks also cover direct SQL, workers and imports, without requiring every
    // writer to opt into a new application lock. Reads remain available; writes
    // finish before this snapshot replacement or wait for its commit.
    const restoreTables = [
      ...Object.values(thinkingBackupTables),
      careerProfiles, careerCases, careerResumes, careerResumeVersions, careerApplications, careerActivities, careerPublications, careerAssets,
      users, areas, projects, taskSeries, tasks, weeklyReviews, tags, taskTags,
      taskCreationRequests, goals, goalProjects, habits, habitTargets, planningApplications,
      timeBlocks, externalCalendars, externalEvents, calendarMutationQueue,
      calendarSyncChannels, notificationPreferences, todayDigestSchedules,
      notificationJobs, notificationJobDeliveries, creditCards, ledgerEntries,
      ledgerSettings, cardSyncs, ledgerImportTombstones, ledgerDuplicateCandidates,
      ...(restoresScenarios ? [ledgerScenarioWorkspaces] : []),
      ...(restoresMonthlyReports ? [ledgerMonthlyReports] : []),
      ledgerClassificationHistory, availableItems, games, documents,
      knowledgeFavorites, knowledgeLinks, collections, collectionRecords,
      notionImports, blobAssets, customEmojis, sideProjects,
      ...(restoresLearning ? [learningProfiles, learningDiagnosticAttempts,
        learningLessonProgress, learningLessonCheckAttempts, learningAssignmentInstances,
        learningSubmissions, learningStudySessions, learningCodingTestAttempts,
        learningWeeklyReviews, learningAiRuns, learningCareerStories,
        learningGlossaryReviews, learningCompetencyEvidence,
        learningCurriculumConditionActivations] : []),
    ].sort((left, right) => getTableName(left).localeCompare(getTableName(right)));
    await tx.execute(sql`lock table ${sql.join(restoreTables.map((table) => sql`${table}`), sql`, `)} in share row exclusive mode`);
    // A processor claims before acquiring its calendar lease. Keep all processing
    // claims protected, even stale ones: an outbound request may still be running.
    const [processingIntent] = await tx.select({ id: calendarMutationQueue.id }).from(calendarMutationQueue)
      .where(and(eq(calendarMutationQueue.userId, userId), eq(calendarMutationQueue.status, "processing"))).limit(1);
    const [activeCalendarOperation] = await tx.select({ id: externalCalendars.id }).from(externalCalendars)
      .where(and(eq(externalCalendars.userId, userId), gt(externalCalendars.operationLeaseUntil, sql`now()`))).limit(1);
    if (processingIntent || activeCalendarOperation) {
      throw new PublicHttpError(409, "BACKUP_CALENDAR_BUSY", "캘린더 작업이 진행 중입니다. 작업이 끝난 뒤 복원 미리보기를 다시 확인해주세요.");
    }
    const current = await buildBackupSnapshot(tx, userId, true);
    if (expectedCurrentRevision) {
      if (currentBackupRevision(current, originalEnvelope) !== expectedCurrentRevision) {
        throw new PublicHttpError(409, "BACKUP_PREVIEW_STALE", "미리보기 이후 데이터가 변경되었습니다. 다시 미리보기를 실행하세요.");
      }
    }
    const merged = preserveThinkingData(originalEnvelope.data, current.data);
    const envelope = { ...originalEnvelope, data: merged.data };
    // All thinking rows are reinserted from the merged snapshot, including unlink
    // tombstones and receipt history. Dependent rows go first during deletion.
    for (const table of Object.values(thinkingBackupTables).reverse()) {
      await tx.delete(table).where(eq(table.userId, userId));
    }
    // Older backups omit these datasets. Preserve only links to restored records,
    // because replacing their parent documents/projects cascades their removal.
    const favoriteRows = Object.hasOwn(envelope.data, "knowledgeFavorites")
      ? restoreRows<typeof knowledgeFavorites.$inferInsert>(envelope, "knowledgeFavorites")
      : retainedKnowledgeRows(await tx.select().from(knowledgeFavorites).where(eq(knowledgeFavorites.userId, userId)), envelope);
    const knowledgeLinkRows = Object.hasOwn(envelope.data, "knowledgeLinks")
      ? restoreRows<typeof knowledgeLinks.$inferInsert>(envelope, "knowledgeLinks")
      : retainedKnowledgeRows(await tx.select().from(knowledgeLinks).where(eq(knowledgeLinks.userId, userId)), envelope);
    const preservedCareerActivities = restoresCareer ? [] : await tx.select().from(careerActivities).where(eq(careerActivities.userId, userId));
    if (restoresCareer) {
      await tx.delete(careerAssets).where(eq(careerAssets.userId, userId));
      await tx.delete(careerPublications).where(eq(careerPublications.userId, userId));
      await tx.delete(careerActivities).where(eq(careerActivities.userId, userId));
      await tx.delete(careerApplications).where(eq(careerApplications.userId, userId));
      await tx.delete(careerResumeVersions).where(eq(careerResumeVersions.userId, userId));
      await tx.delete(careerResumes).where(eq(careerResumes.userId, userId));
      await tx.delete(careerCases).where(eq(careerCases.userId, userId));
      await tx.delete(careerProfiles).where(eq(careerProfiles.userId, userId));
    }
    await tx.delete(knowledgeLinks).where(eq(knowledgeLinks.userId, userId));
    await tx.delete(knowledgeFavorites).where(eq(knowledgeFavorites.userId, userId));
    if (restoresLearning) {
      await tx.delete(learningCurriculumConditionActivations).where(eq(learningCurriculumConditionActivations.userId, userId));
      await tx.delete(learningCompetencyEvidence).where(eq(learningCompetencyEvidence.userId, userId));
      await tx.delete(learningGlossaryReviews).where(eq(learningGlossaryReviews.userId, userId));
      await tx.delete(learningCareerStories).where(eq(learningCareerStories.userId, userId));
      await tx.delete(learningAiRuns).where(eq(learningAiRuns.userId, userId));
      await tx.delete(learningWeeklyReviews).where(eq(learningWeeklyReviews.userId, userId));
      await tx.delete(learningCodingTestAttempts).where(eq(learningCodingTestAttempts.userId, userId));
      await tx.delete(learningStudySessions).where(eq(learningStudySessions.userId, userId));
      await tx.delete(learningSubmissions).where(eq(learningSubmissions.userId, userId));
      await tx.delete(learningAssignmentInstances).where(eq(learningAssignmentInstances.userId, userId));
      await tx.delete(learningLessonCheckAttempts).where(eq(learningLessonCheckAttempts.userId, userId));
      await tx.delete(learningLessonProgress).where(eq(learningLessonProgress.userId, userId));
      await tx.delete(learningDiagnosticAttempts).where(eq(learningDiagnosticAttempts.userId, userId));
      await tx.delete(learningProfiles).where(eq(learningProfiles.id, userId));
    }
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
    await tx
      .delete(taskTags)
      .where(
        inArray(
          taskTags.taskId,
          tx.select({ id: tasks.id }).from(tasks).where(eq(tasks.userId, userId)),
        ),
      );
    await tx.delete(habitTargets).where(eq(habitTargets.userId, userId));
    await tx.delete(habits).where(eq(habits.userId, userId));
    await tx.delete(goalProjects).where(inArray(goalProjects.goalId, tx.select({ id: goals.id }).from(goals).where(eq(goals.userId, userId))));
    await tx.delete(goals).where(eq(goals.userId, userId));
    await tx.delete(taskCreationRequests).where(eq(taskCreationRequests.userId, userId));
    await tx.delete(planningApplications).where(eq(planningApplications.userId, userId));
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
    await tx.delete(availableItems).where(eq(availableItems.userId, userId));
    await tx.delete(ledgerEntries).where(eq(ledgerEntries.userId, userId));
    await tx.delete(ledgerSettings).where(eq(ledgerSettings.userId, userId));
    if (restoresScenarios) {
      await tx.delete(ledgerScenarioWorkspaces).where(eq(ledgerScenarioWorkspaces.userId, userId));
    }
    if (restoresMonthlyReports) {
      await tx.delete(ledgerMonthlyReports).where(eq(ledgerMonthlyReports.userId, userId));
    }
    await tx.delete(cardSyncs).where(eq(cardSyncs.userId, userId));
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
      lastSyncedAt: null,
      lastFullSyncAt: null,
      permissionLostAt: null,
      operationLeaseToken: null,
      operationLeaseUntil: null,
    }));
    const orphanIds = orphanEventIds(envelope);
    const pausedEventIds = new Set((envelope.data.calendarMutationQueue ?? []).map((row) => asRecord(row, "calendarMutationQueue").externalEventId));
    const eventRows = restoreRows<typeof externalEvents.$inferInsert>(envelope, "externalEvents").map((event) => ({
      ...event,
      recoveryRequired: Boolean(event.recoveryRequired) || orphanIds.has(event.id!),
      syncState: pausedEventIds.has(event.id) || orphanIds.has(event.id!) ? "pending" as const : event.syncState,
      syncError: pausedEventIds.has(event.id) ? "백업 복원 후 전송 일시정지" : orphanIds.has(event.id!) ? "이전 백업의 변경 의도가 없어 직접 복구가 필요합니다." : null,
    }));
    const intentRows = (envelope.data.calendarMutationQueue ?? []).map((row) => ({
      ...backupCalendarIntentSchema.parse(row), status: "paused", attempts: 0,
      availableAt: new Date(), lastError: "백업 복원 후 전송 일시정지", processingToken: null,
      processingStartedAt: null, completedAt: null,
    }));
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

    if (restoresLearning) {
      await insertRowsInBatches(tx, learningProfiles, restoreRows<typeof learningProfiles.$inferInsert>(envelope, "learningProfiles"));
      await insertRowsInBatches(tx, learningDiagnosticAttempts, restoreRows<typeof learningDiagnosticAttempts.$inferInsert>(envelope, "learningDiagnosticAttempts"));
      await insertRowsInBatches(tx, learningLessonProgress, restoreRows<typeof learningLessonProgress.$inferInsert>(envelope, "learningLessonProgress"));
      await insertRowsInBatches(tx, learningLessonCheckAttempts, restoreRows<typeof learningLessonCheckAttempts.$inferInsert>(envelope, "learningLessonCheckAttempts"));
      await insertRowsInBatches(tx, learningAssignmentInstances, restoreRows<typeof learningAssignmentInstances.$inferInsert>(envelope, "learningAssignmentInstances"));
      await insertRowsInBatches(tx, learningSubmissions, restoreRows<typeof learningSubmissions.$inferInsert>(envelope, "learningSubmissions"));
      await insertRowsInBatches(tx, learningStudySessions, restoreRows<typeof learningStudySessions.$inferInsert>(envelope, "learningStudySessions"));
      await insertRowsInBatches(tx, learningCodingTestAttempts, restoreRows<typeof learningCodingTestAttempts.$inferInsert>(envelope, "learningCodingTestAttempts"));
      await insertRowsInBatches(tx, learningWeeklyReviews, restoreRows<typeof learningWeeklyReviews.$inferInsert>(envelope, "learningWeeklyReviews"));
      await insertRowsInBatches(tx, learningAiRuns, restoreRows<typeof learningAiRuns.$inferInsert>(envelope, "learningAiRuns"));
      await insertRowsInBatches(tx, learningCareerStories, restoreRows<typeof learningCareerStories.$inferInsert>(envelope, "learningCareerStories"));
      await insertRowsInBatches(tx, learningGlossaryReviews, restoreRows<typeof learningGlossaryReviews.$inferInsert>(envelope, "learningGlossaryReviews"));
      await insertRowsInBatches(tx, learningCompetencyEvidence, restoreRows<typeof learningCompetencyEvidence.$inferInsert>(envelope, "learningCompetencyEvidence"));
      await insertRowsInBatches(tx, learningCurriculumConditionActivations, restoreRows<typeof learningCurriculumConditionActivations.$inferInsert>(envelope, "learningCurriculumConditionActivations"));
    }
    await insertRowsInBatches(tx, areas, areaRows);
    await insertRowsInBatches(tx, projects, projectRows);
    await insertRowsInBatches(tx, taskSeries, seriesRows);
    await insertRowsInBatches(tx, goals, restoreRows<typeof goals.$inferInsert>(envelope, "goals"));
    await insertRowsInBatches(tx, goalProjects, restoreRows<typeof goalProjects.$inferInsert>(envelope, "goalProjects"));
    await insertRowsInBatches(tx, habits, restoreRows<typeof habits.$inferInsert>(envelope, "habits"));
    await insertRowsInBatches(tx, habitTargets, restoreRows<typeof habitTargets.$inferInsert>(envelope, "habitTargets"));
    await insertRowsInBatches(tx, tasks, sortParentsFirst(taskRows, "parentTaskId"));
    if (restoresWeeklyReviews) await insertRowsInBatches(tx, weeklyReviews, weeklyReviewRows);
    await insertRowsInBatches(tx, tags, tagRows);
    await insertRowsInBatches(tx, taskTags, taskTagRows);
    await insertRowsInBatches(tx, externalCalendars, calendarRows);
    await insertRowsInBatches(tx, externalEvents, eventRows);
    await insertRowsInBatches(tx, timeBlocks, timeBlockRows);
    await insertRowsInBatches(tx, calendarMutationQueue, intentRows);
    await insertRowsInBatches(tx, taskCreationRequests, restoreRows<typeof taskCreationRequests.$inferInsert>(envelope, "taskCreationRequests"));
    await insertRowsInBatches(tx, planningApplications, restoreRows<typeof planningApplications.$inferInsert>(envelope, "planningApplications"));
    await insertRowsInBatches(tx, notificationPreferences, notificationPreferenceRows);
    await insertRowsInBatches(tx, todayDigestSchedules, todayDigestScheduleRows);
    await insertRowsInBatches(tx, creditCards, creditCardRows);
    await insertRowsInBatches(tx, ledgerEntries, ledgerEntryRows);
    await insertRowsInBatches(tx, ledgerSettings, ledgerSettingRows);
    if (restoresScenarios) {
      // Restoring an earlier numeric revision must never revive a stale editor's
      // save permission, even when the backup contains its original token.
      const scenarioRows = restoreRows<typeof ledgerScenarioWorkspaces.$inferInsert>(envelope, "ledgerScenarioWorkspaces")
        .map((row) => ({ ...row, revisionToken: randomUUID() }));
      await insertRowsInBatches(tx, ledgerScenarioWorkspaces, scenarioRows);
    }
    if (restoresMonthlyReports) {
      const reportRows = restoreRows<typeof ledgerMonthlyReports.$inferInsert>(envelope, "ledgerMonthlyReports")
        .map((row) => ({ ...row, revisionToken: randomUUID() }));
      await insertRowsInBatches(tx, ledgerMonthlyReports, reportRows);
    }
    await insertRowsInBatches(tx, cardSyncs, cardSyncRows);
    await insertRowsInBatches(tx, ledgerImportTombstones, ledgerImportTombstoneRows);
    await insertRowsInBatches(tx, ledgerDuplicateCandidates, ledgerDuplicateCandidateRows);
    await insertRowsInBatches(tx, ledgerClassificationHistory, ledgerClassificationHistoryRows);
    await insertRowsInBatches(tx, availableItems, availableRows);
    await insertRowsInBatches(tx, games, gameRows);
    await insertRowsInBatches(tx, documents, sortParentsFirst(documentRows, "parentId"));
    await insertRowsInBatches(tx, knowledgeFavorites, favoriteRows);
    await insertRowsInBatches(tx, knowledgeLinks, knowledgeLinkRows);
    await insertRowsInBatches(tx, collections, collectionRows);
    await insertRowsInBatches(tx, collectionRecords, recordRows);
    await insertRowsInBatches(tx, notionImports, importRows);
    await insertRowsInBatches(tx, blobAssets, assetRows);
    await insertRowsInBatches(tx, customEmojis, customEmojiRows);
    for (const name of thinkingDatasetNames) {
      await insertRowsInBatches(tx, thinkingBackupTables[name], restoreRows<(typeof thinkingBackupTables)[typeof name]["$inferInsert"]>(envelope, name));
    }
    await insertRowsInBatches(tx, sideProjects, sideProjectRows);
    if (restoresCareer) {
      await insertRowsInBatches(tx, careerProfiles, restoreRows<typeof careerProfiles.$inferInsert>(envelope, "careerProfiles"));
      await insertRowsInBatches(tx, careerCases, restoreRows<typeof careerCases.$inferInsert>(envelope, "careerCases"));
      await insertRowsInBatches(tx, careerResumes, restoreRows<typeof careerResumes.$inferInsert>(envelope, "careerResumes"));
      await insertRowsInBatches(tx, careerResumeVersions, restoreRows<typeof careerResumeVersions.$inferInsert>(envelope, "careerResumeVersions"));
      await insertRowsInBatches(tx, careerApplications, restoreRows<typeof careerApplications.$inferInsert>(envelope, "careerApplications"));
      await insertRowsInBatches(tx, careerActivities, restoreRows<typeof careerActivities.$inferInsert>(envelope, "careerActivities"));
      await insertRowsInBatches(tx, careerPublications, restoreRows<typeof careerPublications.$inferInsert>(envelope, "careerPublications"));
      await insertRowsInBatches(tx, careerAssets, restoreRows<typeof careerAssets.$inferInsert>(envelope, "careerAssets"));

    } else {
      const taskIds = new Set(taskRows.map((row) => row.id));
      const eventIds = new Set(eventRows.map((row) => row.id));
      for (const activity of preservedCareerActivities) {
        await tx.update(careerActivities).set({
          taskId: activity.taskId && taskIds.has(activity.taskId) ? activity.taskId : null,
          eventId: activity.eventId && eventIds.has(activity.eventId) ? activity.eventId : null,
        }).where(and(eq(careerActivities.id, activity.id), eq(careerActivities.userId, userId)));
      }
    }
    await tx
      .update(users)
      .set({ timeZone: envelope.timeZone, ...envelope.dayWindow, updatedAt: new Date() })
      .where(eq(users.id, userId));
    await ensureNotificationDefaultsAndSchedulesInTransaction(tx, userId, new Date(), {
      createDigestScheduleWhenMissing:
        restoresNotificationPreferences && !restoresTodayDigestSchedules,
    });
    return Object.fromEntries(
      restoreDatasetNames.map((name) => [name, name === "knowledgeFavorites" ? favoriteRows.length : name === "knowledgeLinks" ? knowledgeLinkRows.length : (envelope.data[name] ?? []).length]),
    );
  }).catch((error: unknown) => {
    const cause = error instanceof Error && error.cause ? error.cause : error;
    if (typeof cause === "object" && cause !== null && "code" in cause && ["55P03", "40P01"].includes(String(cause.code))) {
      throw new PublicHttpError(409, "BACKUP_RESTORE_BUSY", "다른 저장 작업이 진행 중입니다. 잠시 후 복원 미리보기를 다시 확인해주세요.");
    }
    throw error;
  });
  return {
    restored,
    calendarResyncRequired: (envelope.data.externalCalendars ?? []).length,
    pausedCalendarIntents: (envelope.data.calendarMutationQueue ?? []).length,
    orphanCalendarEvents: orphanEventIds(envelope).size,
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
  const careerKeys = careerDatasetNames.filter((name) => Object.hasOwn(envelope.data, name));
  if (careerKeys.length !== 0 && careerKeys.length !== careerDatasetNames.length) {
    throw new PublicHttpError(400, "INCOMPLETE_CAREER_BACKUP", "커리어 백업에는 모든 커리어 기록이 함께 있어야 합니다.");
  }
  if (envelope.data.careerPublications) {
    envelope.data.careerPublications = envelope.data.careerPublications.map((value) => ({ ...asRecord(value, "careerPublications"), active: false }));
  }
  const learningKeys = learningDatasetNames.filter((name) => Object.hasOwn(envelope.data, name));
  if (learningKeys.length !== 0 && learningKeys.length !== learningDatasetNames.length) {
    throw new PublicHttpError(400, "INCOMPLETE_LEARNING_BACKUP", "학습 백업에는 프로필과 모든 학습 기록 테이블이 함께 있어야 합니다.");
  }
  for (const name of Object.keys(envelope.data)) {
    if (!restoreDatasetNames.includes(name as RestoreDatasetName)) throw new PublicHttpError(400, "UNKNOWN_BACKUP_DATASET", `지원하지 않는 백업 데이터: ${name}`);
  }
  try {
    // The schema strips unrecognized payload/runtime fields before preview or insertion.
    if (envelope.data.calendarMutationQueue) envelope.data.calendarMutationQueue = envelope.data.calendarMutationQueue.map((row) => backupCalendarIntentSchema.parse(row));
  } catch { throw new PublicHttpError(400, "INVALID_BACKUP_CALENDAR_INTENT", "캘린더 변경 의도의 형식이 유효하지 않습니다."); }
  assertBackupOwnership(envelope);
  validateCareerBackup(envelope.data);
  validateScenarioBackup(envelope.data);
  validateMonthlyReportBackup(envelope.data);
  validateThinkingBackup(envelope.data);
  assertBackupRelations(envelope);
  return envelope;
}

function assertBackupOwnership(envelope: BackupEnvelope) {
  for (const name of restoreDatasetNames) {
    if (name === "taskTags" || name === "goalProjects") continue;
    for (const value of envelope.data[name] ?? []) {
      const record = asRecord(value, name);
      const rowOwner = name === "learningProfiles" ? record.id : record.userId;
      if (rowOwner !== envelope.userId) {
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

  for (const record of rows("careerProfiles")) {
    for (const caseId of record.featuredCaseIds as string[]) reference("careerProfiles", { caseId }, "caseId", "careerCases");
  }
  for (const record of rows("careerResumeVersions")) reference("careerResumeVersions", record, "resumeId", "careerResumes");
  for (const record of rows("careerActivities")) {
    reference("careerActivities", record, "applicationId", "careerApplications");
    reference("careerActivities", record, "taskId", "tasks");
    reference("careerActivities", record, "eventId", "externalEvents");
  }
  for (const record of rows("careerAssets")) {
    if (typeof record.pathname !== "string" || !new RegExp(`^career/${envelope.userId}/${record.id}\\.(png|jpg|gif|webp)$`).test(record.pathname)) {
      throw new PublicHttpError(400, "INVALID_CAREER_ASSET", "커리어 이미지의 저장 경로가 소유자와 일치하지 않습니다.");
    }
  }
  for (const name of learningDatasetNames) {
    if (name === "learningProfiles") continue;
    for (const record of rows(name)) reference(name, record, "userId", "learningProfiles");
  }
  for (const record of rows("learningSubmissions")) {
    reference("learningSubmissions", record, "assignmentInstanceId", "learningAssignmentInstances");
  }

  for (const record of rows("goals")) reference("goals", record, "areaId", "areas");
  for (const record of rows("goalProjects")) {
    reference("goalProjects", record, "goalId", "goals");
    reference("goalProjects", record, "projectId", "projects");
  }
  for (const record of rows("habits")) {
    reference("habits", record, "seriesId", "taskSeries");
    reference("habits", record, "goalId", "goals");
  }
  for (const record of rows("habitTargets")) reference("habitTargets", record, "habitId", "habits");
  for (const record of rows("taskCreationRequests")) reference("taskCreationRequests", record, "taskId", "tasks");
  for (const record of rows("calendarMutationQueue")) {
    reference("calendarMutationQueue", record, "externalCalendarId", "externalCalendars");
    reference("calendarMutationQueue", record, "externalEventId", "externalEvents");
    const event = rows("externalEvents").find((event) => event.id === record.externalEventId);
    if (event && event.externalCalendarId !== record.externalCalendarId) throw new PublicHttpError(400, "INVALID_BACKUP_RELATION", "캘린더 변경 의도와 일정의 캘린더가 일치하지 않습니다.");
    const intent = backupCalendarIntentSchema.parse(record);
    for (const block of intent.rollbackBlocks ?? []) {
      if (block.userId !== envelope.userId) throw new PublicHttpError(403, "BACKUP_ROW_OWNER_MISMATCH", "캘린더 복구 시간 블록의 소유권이 일치하지 않습니다.");
      reference("calendarMutationQueue", block, "taskId", "tasks");
      reference("calendarMutationQueue", block, "externalCalendarId", "externalCalendars");
      reference("calendarMutationQueue", block, "externalEventId", "externalEvents");
    }
    if (intent.operation !== "delete_event") {
      const privateFields = intent.payload.extendedProperties?.private;
      if (privateFields) {
        reference("calendarMutationQueue", { taskId: privateFields.lifeOsTaskId }, "taskId", "tasks");
        reference("calendarMutationQueue", { timeBlockId: privateFields.lifeOsTimeBlockId }, "timeBlockId", "timeBlocks");
      }
    }
  }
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
    reference("ledgerEntries", record, "recurringEntryId", "ledgerEntries");
  }
  const cardImportAccounts = new Set<string>();
  for (const record of rows("creditCards")) {
    const aliases = z.array(hyundaiCardImportAccountSchema).max(100).safeParse(record.importAccounts ?? []);
    const target = creditCardSchema.shape.monthlyTargetAmount.safeParse(record.monthlyTargetAmount);
    if (!aliases.success || !target.success || record.importAccounts === null) {
      throw new PublicHttpError(400, "INVALID_BACKUP_CREDIT_CARD", "카드 동기화 식별값 또는 월 목표 금액이 유효하지 않습니다.");
    }
    for (const account of aliases.data) {
      if (cardImportAccounts.has(account)) {
        throw new PublicHttpError(400, "INVALID_BACKUP_CREDIT_CARD_LINK", "카드 동기화 식별값은 한 카드에만 연결할 수 있습니다.");
      }
      cardImportAccounts.add(account);
    }
  }
  for (const record of rows("availableItems")) {
    reference("availableItems", record, "creditCardId", "creditCards");
    reference("availableItems", record, "linkedEntryId", "ledgerEntries");
    const status = record.status ?? "planned";
    if (!["planned", "linked", "cancelled"].includes(String(status)) || (status === "linked") !== (typeof record.linkedEntryId === "string")) {
      throw new PublicHttpError(400, "INVALID_BACKUP_AVAILABLE_LINK", "현금 예정과 거래의 연결 상태가 유효하지 않습니다.");
    }
  }
  for (const record of rows("documents")) {
    reference("documents", record, "gameId", "games");
    reference("documents", record, "parentId", "documents");
  }
  for (const record of rows("knowledgeFavorites")) reference("knowledgeFavorites", record, "documentId", "documents");
  for (const record of rows("knowledgeLinks")) {
    reference("knowledgeLinks", record, "documentId", "documents");
    reference("knowledgeLinks", record, "projectId", "projects");
    if ((typeof record.projectId === "string") === (typeof record.lessonSlug === "string")) {
      throw new PublicHttpError(400, "INVALID_BACKUP_KNOWLEDGE_LINK", "문서 연결 대상이 유효하지 않습니다.");
    }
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
  if (name === "thinkingThoughts") return String(record.documentId);
  if (name === "goalProjects") return `${record.goalId}:${record.projectId}`;
  if (name === "taskTags") return `${record.taskId}:${record.tagId}`;
  if (name === "ledgerSettings") return `${record.userId}:${record.key}`;
  if (name === "ledgerScenarioWorkspaces") return String(record.userId);
  if (name === "ledgerMonthlyReports") return `${record.userId}:${record.month}`;
  if (name === "notificationPreferences") return `${record.userId}:${record.kind}`;
  if (name === "knowledgeFavorites") return `${record.userId}:${record.documentId}`;
  if (typeof record.id === "string") return record.id;
  return `${name}:${index}:${canonicalValue(record)}`;
}

function canonicalValue(value: unknown): string {
  function normalize(item: unknown): unknown {
    if (item instanceof Date) return item.toISOString();
    if (Array.isArray(item)) return item.map(normalize);
    if (item && typeof item === "object") return Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, normalize(child)]));
    return item;
  }
  return JSON.stringify(normalize(value));
}

function currentBackupRevision(current: { timeZone: string; dayWindow?: unknown; data: Record<string, unknown[]> }, target: BackupEnvelope) {
  const data = Object.fromEntries(restoreDatasetNames.filter((name) => !shouldPreserveCurrentDataset(name, target)).map((name) => [name, (current.data[name] ?? []).map(canonicalValue).sort()]));
  return sha256(canonicalValue({ timeZone: current.timeZone, dayWindow: current.dayWindow, data }));
}

function orphanEventIds(envelope: BackupEnvelope) {
  const linkedEvents = new Set((envelope.data.calendarMutationQueue ?? []).map((row) => asRecord(row, "calendarMutationQueue").externalEventId));
  return new Set((envelope.data.externalEvents ?? []).map((row) => asRecord(row, "externalEvents"))
    .filter((event) => {
      // v1 omitted the mutation queue, so a local delete tombstone may represent an
      // unsent delete. v2 preserves active delete intents and can safely distinguish
      // completed tombstones from work that still needs an explicit resolution.
      const legacyDelete = envelope.version === 1
        && (event.syncState === "deleted" || (event.deletedAt !== null && event.deletedAt !== undefined));
      return (["pending", "conflict", "failed"].includes(String(event.syncState)) || legacyDelete)
        && !linkedEvents.has(event.id);
    }).map((event) => event.id));
}

function restoreRows<T>(envelope: BackupEnvelope, name: RestoreDatasetName) {
  return (envelope.data[name] ?? []).map((value) => {
    let record = asRecord(value, name);
    if (name === "learningStudySessions" && record.source === undefined) {
      const automatic = record.activityType === "practice" && typeof record.lessonId === "string"
        && ["attempted", "review_needed", "solved"].some((result) => record.note === `코딩 테스트 · ${record.lessonId} · ${result}`)
        && (envelope.data.learningCodingTestAttempts ?? []).some((attempt) => asRecord(attempt, "learningCodingTestAttempts").problemId === record.lessonId);
      record = { ...record, source: automatic ? "coding_test" : "manual", updatedAt: record.updatedAt ?? record.createdAt };
    }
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

function retainedKnowledgeRows<T extends { documentId: string; projectId?: string | null }>(records: T[], envelope: BackupEnvelope) {
  const documentIds = new Set((envelope.data.documents ?? []).map((row) => asRecord(row, "documents").id));
  const projectIds = new Set((envelope.data.projects ?? []).map((row) => asRecord(row, "projects").id));
  return records.filter((row) => documentIds.has(row.documentId) && (!row.projectId || projectIds.has(row.projectId)));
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
