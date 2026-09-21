import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { getDb, getPool } from "@/db/client";
import {
  areas,
  blobAssets,
  calendarSyncChannels,
  creditCards,
  customEmojis,
  externalCalendars,
  ledgerClassificationHistory,
  ledgerDuplicateCandidates,
  ledgerEntries,
  ledgerImportTombstones,
  notificationJobs,
  notificationPreferences,
  projects,
  pushSubscriptions,
  tasks,
  timeBlocks,
  todayDigestSchedules,
  users,
  weeklyReviews,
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
  it("serializes restore with concurrent writes instead of mixing changes into replacement", async () => {
    const [user] = await getDb().insert(users).values({ email: `backup-lock-${randomUUID()}@life-os.local` }).returning();
    const [task] = await getDb().insert(tasks).values({ userId: user.id, title: "백업 원본" }).returning();
    const ciphertext = encryptSecret(JSON.stringify(await buildBackupEnvelope(user.id)), "BACKUP_ENCRYPTION_KEY");
    await getDb().update(tasks).set({ title: "복원 전 변경" }).where(eq(tasks.id, task.id));
    const blocker = await getPool().connect();
    let restoring: Promise<unknown> | undefined;
    let writing: Promise<unknown> | undefined;
    let blocked = false;
    try {
      await blocker.query("begin"); blocked = true;
      await blocker.query("lock table tasks in row exclusive mode");
      restoring = restoreEncryptedBackup(user.id, ciphertext, sha256(ciphertext));
      await vi.waitFor(async () => {
        const { rows } = await getPool().query("select count(*)::int as count from pg_locks where database = (select oid from pg_database where datname = current_database()) and relation = 'tasks'::regclass and mode = 'ShareRowExclusiveLock' and not granted");
        expect(rows[0].count).toBe(1);
      }, { timeout: 3000, interval: 10 });
      const newTaskId = randomUUID();
      writing = getDb().insert(tasks).values({ id: newTaskId, userId: user.id, title: "복원 뒤 저장" }).then(() => undefined);
      await vi.waitFor(async () => {
        const { rows } = await getPool().query("select count(*)::int as count from pg_locks where database = (select oid from pg_database where datname = current_database()) and relation = 'tasks'::regclass and mode = 'RowExclusiveLock' and not granted");
        expect(rows[0].count).toBe(1);
      }, { timeout: 3000, interval: 10 });
      await blocker.query("commit"); blocked = false;
      await Promise.all([restoring, writing]);
      const saved = await getDb().select().from(tasks).where(eq(tasks.userId, user.id));
      expect(saved.find((row) => row.id === task.id)?.title).toBe("백업 원본");
      expect(saved.find((row) => row.id === newTaskId)?.title).toBe("복원 뒤 저장");
    } finally {
      if (blocked) await blocker.query("rollback");
      blocker.release();
      await Promise.allSettled([restoring, writing]);
      await getDb().delete(users).where(eq(users.id, user.id));
    }
  });

  it("restores a legacy credit-card snapshot without a catalog identity", async () => {
    const [legacyUser] = await getDb().insert(users).values({
      email: `backup-legacy-card-${randomUUID()}@life-os.local`,
    }).returning();
    try {
      const [card] = await getDb().insert(creditCards).values({
        userId: legacyUser.id,
        name: "Z work Edition2",
        catalogCardId: "hyundai-z-work-edition2",
        statementClosingDay: 25,
        paymentDay: 14,
      }).returning();
      const envelope = JSON.parse(JSON.stringify(await buildBackupEnvelope(legacyUser.id))) as {
        data: { creditCards: Array<Record<string, unknown>> };
      };
      delete envelope.data.creditCards[0].catalogCardId;
      const ciphertext = encryptSecret(JSON.stringify(envelope), "BACKUP_ENCRYPTION_KEY");
      const preview = await previewBackupRestore(legacyUser.id, ciphertext);

      await restoreEncryptedBackup(legacyUser.id, ciphertext, preview.sha256);

      expect(await getDb().select().from(creditCards).where(eq(creditCards.id, card.id)))
        .toEqual([expect.objectContaining({ catalogCardId: null, statementClosingDay: 25, paymentDay: 14 })]);
    } finally {
      await getDb().delete(users).where(eq(users.id, legacyUser.id));
    }
  });

  it("recreates a digest schedule from an older backup that only has preferences", async () => {
    const [legacyUser] = await getDb()
      .insert(users)
      .values({
        email: `backup-legacy-${randomUUID()}@life-os.local`,
        timeZone: "Asia/Seoul",
      })
      .returning();

    try {
      await getDb().insert(notificationPreferences).values([
        {
          userId: legacyUser.id,
          kind: "today_digest",
          enabled: true,
          localTime: "11:35",
        },
        {
          userId: legacyUser.id,
          kind: "time_block_reminder",
          enabled: true,
          leadMinutes: 10,
        },
      ]);
      const envelope = JSON.parse(JSON.stringify(await buildBackupEnvelope(legacyUser.id))) as {
        data: Record<string, unknown>;
      };
      delete envelope.data.todayDigestSchedules;
      const ciphertext = encryptSecret(JSON.stringify(envelope), "BACKUP_ENCRYPTION_KEY");
      const preview = await previewBackupRestore(legacyUser.id, ciphertext);

      await restoreEncryptedBackup(legacyUser.id, ciphertext, preview.sha256);

      expect(
        await getDb()
          .select({ localTime: todayDigestSchedules.localTime })
          .from(todayDigestSchedules)
          .where(eq(todayDigestSchedules.userId, legacyUser.id)),
      ).toEqual([{ localTime: "11:35" }]);
    } finally {
      await getDb().delete(users).where(eq(users.id, legacyUser.id));
    }
  });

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
    await getDb().insert(notificationPreferences).values([
      {
        userId: ownerId,
        kind: "today_digest",
        enabled: true,
        localTime: "10:05",
      },
      {
        userId: ownerId,
        kind: "time_block_reminder",
        enabled: true,
        leadMinutes: 15,
      },
    ]);
    const digestSchedules = await getDb()
      .insert(todayDigestSchedules)
      .values([
        {
          userId: ownerId,
          localTime: "10:05",
          enabled: true,
          onlyIfUnacknowledged: false,
        },
        {
          userId: ownerId,
          localTime: "15:00",
          enabled: true,
          onlyIfUnacknowledged: true,
        },
      ])
      .returning();
    const [timeBlock] = await getDb()
      .insert(timeBlocks)
      .values({
        userId: ownerId,
        taskId: task.id,
        startsAt: new Date(Date.now() + 24 * 60 * 60_000),
        endsAt: new Date(Date.now() + 25 * 60 * 60_000),
        timeZone: "Asia/Seoul",
      })
      .returning();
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
    const ledgerEntryIds = [`backup-ledger-${randomUUID()}`, `backup-ledger-${randomUUID()}`];
    const [creditCard] = await getDb().insert(creditCards).values({
      userId: ownerId,
      name: `백업 카드-${randomUUID()}`,
      catalogCardId: "hyundai-z-work-edition2",
      statementClosingDay: 25,
      paymentDay: 14,
    }).returning();
    await getDb().insert(ledgerEntries).values(ledgerEntryIds.map((id, index) => ({
      id,
      userId: ownerId,
      title: `백업 원장 ${index + 1}`,
      amount: 10_000,
      kind: "expense",
      cadence: "variable",
      category: "기타",
      date: "2026-08-01",
      repeat: "none",
      account: "현대카드",
      paymentMethod: "credit-card",
      creditCardId: index === 0 ? creditCard.id : null,
      source: "hyundai-card",
      sourceKey: `backup-source-${randomUUID()}`,
      aggregationStatus: index === 0 ? "included" : "review",
    })));
    const [duplicateCandidate] = await getDb().insert(ledgerDuplicateCandidates).values({
      userId: ownerId,
      existingEntryId: ledgerEntryIds[0],
      candidateEntryId: ledgerEntryIds[1],
      duplicateKey: `backup-duplicate-${randomUUID()}`,
      reason: "백업 검증",
      candidateAggregationStatus: "included",
    }).returning();
    const [tombstone] = await getDb().insert(ledgerImportTombstones).values({
      userId: ownerId,
      source: "hyundai-card",
      sourceKey: `backup-tombstone-${randomUUID()}`,
      title: "백업 무시 항목",
      amount: 5_000,
      date: "2026-08-01",
      reason: "deleted",
    }).returning();
    const [classificationHistory] = await getDb().insert(ledgerClassificationHistory).values({
      userId: ownerId,
      entryId: ledgerEntryIds[0],
      beforeValue: { category: "기타" },
      afterValue: { category: "개인 생활비" },
      reason: "manual",
    }).returning();
    const [weeklyReview] = await getDb().insert(weeklyReviews).values({
      userId: ownerId,
      weekStart: "2026-07-27",
      currentStep: 5,
      wentWell: "백업 시점 회고",
      focusItems: ["집중 1", "집중 2", "집중 3"],
      snapshot: backupReviewSnapshot("2026-07-27"),
      completedAt: new Date("2026-08-02T12:00:00.000Z"),
    }).returning();
    const envelope = await buildBackupEnvelope(ownerId);
    const ciphertext = encryptSecret(JSON.stringify(envelope), "BACKUP_ENCRYPTION_KEY");

    await getDb().delete(ledgerDuplicateCandidates).where(eq(ledgerDuplicateCandidates.id, duplicateCandidate.id));
    await getDb().delete(ledgerClassificationHistory).where(eq(ledgerClassificationHistory.id, classificationHistory.id));
    await getDb().delete(ledgerImportTombstones).where(eq(ledgerImportTombstones.id, tombstone.id));
    await getDb().delete(ledgerEntries).where(eq(ledgerEntries.userId, ownerId));
    await getDb().delete(creditCards).where(eq(creditCards.id, creditCard.id));
    await getDb().delete(customEmojis).where(eq(customEmojis.id, customEmoji.id));
    await getDb().delete(blobAssets).where(eq(blobAssets.id, emojiAsset.id));
    await getDb().update(tasks).set({ title: "미리보기 전 변경" }).where(eq(tasks.id, task.id));
    await getDb().update(weeklyReviews).set({ wentWell: "미리보기 전 변경" }).where(eq(weeklyReviews.id, weeklyReview.id));
    await getDb()
      .update(notificationPreferences)
      .set({ localTime: "11:00" })
      .where(
        and(
          eq(notificationPreferences.userId, ownerId),
          eq(notificationPreferences.kind, "today_digest"),
        ),
      );
    await getDb()
      .update(todayDigestSchedules)
      .set({ localTime: "16:00" })
      .where(eq(todayDigestSchedules.id, digestSchedules[1].id));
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
    expect(preview.changes.weeklyReviews.update).toBe(1);
    expect(preview.changes.notificationPreferences.update).toBe(1);
    expect(preview.changes.todayDigestSchedules.update).toBe(1);
    expect(preview.changes.customEmojis.create).toBe(1);
    expect(preview.changes.creditCards.create).toBe(1);
    expect(preview.changes.ledgerDuplicateCandidates.create).toBe(1);
    expect(preview.changes.ledgerImportTombstones.create).toBe(1);
    expect(preview.changes.ledgerClassificationHistory.create).toBe(1);
    expect((await getDb().select().from(tasks).where(eq(tasks.id, task.id)))[0].title).toBe("미리보기 전 변경");
    await expect(previewBackupRestore(strangerId, ciphertext)).rejects.toMatchObject({ status: 403 });
    await expect(restoreEncryptedBackup(ownerId, ciphertext, "0".repeat(64))).rejects.toMatchObject({ status: 409 });

    await restoreEncryptedBackup(ownerId, ciphertext, preview.sha256);
    expect((await getDb().select().from(tasks).where(eq(tasks.id, task.id)))[0].title).toBe("백업 시점 제목");
    expect((await getDb().select().from(weeklyReviews).where(eq(weeklyReviews.id, weeklyReview.id)))[0].wentWell).toBe("백업 시점 회고");
    expect((await getDb().select().from(users).where(eq(users.id, ownerId)))[0].timeZone).toBe("Asia/Seoul");
    expect(await getDb().select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, ownerId))).toHaveLength(1);
    expect(await getDb().select().from(calendarSyncChannels).where(eq(calendarSyncChannels.userId, ownerId))).toHaveLength(0);
    expect(
      await getDb()
        .select({ kind: notificationPreferences.kind, localTime: notificationPreferences.localTime, leadMinutes: notificationPreferences.leadMinutes })
        .from(notificationPreferences)
        .where(eq(notificationPreferences.userId, ownerId)),
    ).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "today_digest", localTime: "10:05" }),
      expect.objectContaining({ kind: "time_block_reminder", leadMinutes: 15 }),
    ]));
    expect(
      await getDb()
        .select({
          localTime: todayDigestSchedules.localTime,
          onlyIfUnacknowledged: todayDigestSchedules.onlyIfUnacknowledged,
        })
        .from(todayDigestSchedules)
        .where(eq(todayDigestSchedules.userId, ownerId)),
    ).toEqual(expect.arrayContaining([
      { localTime: "10:05", onlyIfUnacknowledged: false },
      { localTime: "15:00", onlyIfUnacknowledged: true },
    ]));
    expect(
      await getDb()
        .select({ kind: notificationJobs.kind, sourceId: notificationJobs.sourceId })
        .from(notificationJobs)
        .where(eq(notificationJobs.userId, ownerId)),
    ).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "today_digest" }),
      expect.objectContaining({ kind: "time_block_reminder", sourceId: timeBlock.id }),
    ]));
    expect(
      await getDb().select().from(customEmojis).where(eq(customEmojis.id, customEmoji.id)),
    ).toHaveLength(1);
    expect(await getDb().select().from(ledgerDuplicateCandidates).where(eq(ledgerDuplicateCandidates.id, duplicateCandidate.id))).toHaveLength(1);
    expect(await getDb().select().from(ledgerImportTombstones).where(eq(ledgerImportTombstones.id, tombstone.id))).toHaveLength(1);
    expect(await getDb().select().from(ledgerClassificationHistory).where(eq(ledgerClassificationHistory.id, classificationHistory.id))).toHaveLength(1);
    expect(await getDb().select().from(creditCards).where(eq(creditCards.id, creditCard.id)))
      .toEqual([expect.objectContaining({ catalogCardId: "hyundai-z-work-edition2", statementClosingDay: 25, paymentDay: 14 })]);
    expect(await getDb().select().from(ledgerEntries).where(eq(ledgerEntries.id, ledgerEntryIds[0])))
      .toEqual([expect.objectContaining({ creditCardId: creditCard.id })]);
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
      await getDb().select().from(weeklyReviews).where(eq(weeklyReviews.userId, ownerId)),
    ).toEqual([expect.objectContaining({ wentWell: "백업 시점 회고" })]);
    expect(
      await getDb()
        .select()
        .from(externalCalendars)
        .where(and(eq(externalCalendars.userId, ownerId), eq(externalCalendars.name, "백업 캘린더"))),
    ).toHaveLength(1);
  });

  it("preserves notification preferences when restoring an older version-1 backup", async () => {
    const envelope = JSON.parse(JSON.stringify(await buildBackupEnvelope(ownerId))) as {
      data: Record<string, unknown>;
    };
    delete envelope.data.notificationPreferences;
    delete envelope.data.todayDigestSchedules;
    delete envelope.data.weeklyReviews;
    await getDb()
      .update(notificationPreferences)
      .set({ localTime: "12:00" })
      .where(
        and(
          eq(notificationPreferences.userId, ownerId),
          eq(notificationPreferences.kind, "today_digest"),
        ),
      );
    await getDb()
      .update(todayDigestSchedules)
      .set({ localTime: "12:00" })
      .where(
        and(
          eq(todayDigestSchedules.userId, ownerId),
          eq(todayDigestSchedules.localTime, "10:05"),
        ),
      );
    await getDb()
      .update(weeklyReviews)
      .set({ wentWell: "구버전 백업에서도 보존" })
      .where(eq(weeklyReviews.userId, ownerId));
    const ciphertext = encryptSecret(JSON.stringify(envelope), "BACKUP_ENCRYPTION_KEY");
    const preview = await previewBackupRestore(ownerId, ciphertext);

    expect(preview.changes.notificationPreferences).toMatchObject({
      create: 0,
      update: 0,
      delete: 0,
    });
    expect(preview.changes.todayDigestSchedules).toMatchObject({
      create: 0,
      update: 0,
      delete: 0,
    });
    expect(preview.changes.weeklyReviews).toMatchObject({
      create: 0,
      update: 0,
      delete: 0,
    });
    await restoreEncryptedBackup(ownerId, ciphertext, preview.sha256);
    expect(
      await getDb()
        .select({ localTime: notificationPreferences.localTime })
        .from(notificationPreferences)
        .where(
          and(
            eq(notificationPreferences.userId, ownerId),
            eq(notificationPreferences.kind, "today_digest"),
          ),
        ),
    ).toEqual([{ localTime: "12:00" }]);
    expect(
      await getDb()
        .select({ localTime: todayDigestSchedules.localTime })
        .from(todayDigestSchedules)
        .where(
          and(
            eq(todayDigestSchedules.userId, ownerId),
            eq(todayDigestSchedules.enabled, true),
          ),
        )
        .orderBy(todayDigestSchedules.localTime),
    ).toEqual(expect.arrayContaining([{ localTime: "12:00" }]));
    expect(
      await getDb()
        .select({ wentWell: weeklyReviews.wentWell })
        .from(weeklyReviews)
        .where(eq(weeklyReviews.userId, ownerId)),
    ).toEqual([{ wentWell: "구버전 백업에서도 보존" }]);
  });
});

describe("backup restore at scale", () => {
  it("round-trips more ledger entries than one INSERT can bind", async () => {
    const [bulkUser] = await getDb()
      .insert(users)
      .values({
        email: `backup-bulk-${randomUUID()}@life-os.local`,
        timeZone: "Asia/Seoul",
      })
      .returning();

    try {
      // ledger_entries binds 33 parameters per row, so a single INSERT tops out near 1,985
      // rows against the 65535 bind parameter limit.
      const entryCount = 2_100;
      const rows = Array.from({ length: entryCount }, (_, index) => ({
        id: `bulk-${index}`,
        userId: bulkUser.id,
        title: `대량 거래 ${index}`,
        amount: 1_000 + index,
        kind: "expense",
        cadence: "variable",
        category: "생활",
        date: "2026-05-01",
        repeat: "none",
        account: "현금",
      }));
      for (let start = 0; start < rows.length; start += 500) {
        await getDb().insert(ledgerEntries).values(rows.slice(start, start + 500));
      }

      const envelope = await buildBackupEnvelope(bulkUser.id);
      expect(envelope.data.ledgerEntries).toHaveLength(entryCount);

      await getDb().delete(ledgerEntries).where(eq(ledgerEntries.userId, bulkUser.id));

      const ciphertext = encryptSecret(JSON.stringify(envelope), "BACKUP_ENCRYPTION_KEY");
      const preview = await previewBackupRestore(bulkUser.id, ciphertext);
      await restoreEncryptedBackup(bulkUser.id, ciphertext, preview.sha256);

      expect(
        await getDb()
          .select({ id: ledgerEntries.id })
          .from(ledgerEntries)
          .where(eq(ledgerEntries.userId, bulkUser.id)),
      ).toHaveLength(entryCount);
    } finally {
      await getDb().delete(users).where(eq(users.id, bulkUser.id));
    }
  }, 60_000);

  it("restores a task tree whose children land in an earlier batch than their parents", async () => {
    const [treeUser] = await getDb()
      .insert(users)
      .values({
        email: `backup-tree-${randomUUID()}@life-os.local`,
        timeZone: "Asia/Seoul",
      })
      .returning();

    try {
      // tasks binds 21 parameters per row, so batches hold 1,560 rows. Enough parents and
      // children to guarantee a child sits in an earlier batch than its parent.
      const parentCount = 900;
      const parentRows = Array.from({ length: parentCount }, () => ({
        userId: treeUser.id,
        title: "상위 작업",
        status: "active" as const,
      }));
      const parents = await getDb().insert(tasks).values(parentRows).returning({ id: tasks.id });
      const childRows = parents.map((parent) => ({
        userId: treeUser.id,
        title: "하위 작업",
        status: "active" as const,
        parentTaskId: parent.id,
      }));
      for (let start = 0; start < childRows.length; start += 500) {
        await getDb().insert(tasks).values(childRows.slice(start, start + 500));
      }

      const envelope = await buildBackupEnvelope(treeUser.id);
      expect(envelope.data.tasks).toHaveLength(parentCount * 2);
      // Backups are exported in heap order, which an update to a parent row is enough to
      // reverse. Force the hostile order so the batch boundary really is crossed with a
      // child ahead of its parent.
      envelope.data.tasks = [...envelope.data.tasks].reverse();

      await getDb().delete(tasks).where(eq(tasks.userId, treeUser.id));

      const ciphertext = encryptSecret(JSON.stringify(envelope), "BACKUP_ENCRYPTION_KEY");
      const preview = await previewBackupRestore(treeUser.id, ciphertext);
      await restoreEncryptedBackup(treeUser.id, ciphertext, preview.sha256);

      const restored = await getDb()
        .select({ id: tasks.id, parentTaskId: tasks.parentTaskId })
        .from(tasks)
        .where(eq(tasks.userId, treeUser.id));
      expect(restored).toHaveLength(parentCount * 2);
      expect(restored.filter((task) => task.parentTaskId !== null)).toHaveLength(parentCount);
    } finally {
      await getDb().delete(users).where(eq(users.id, treeUser.id));
    }
  }, 60_000);
});

function backupReviewSnapshot(weekStart: string) {
  return {
    version: 1 as const,
    period: {
      weekStart,
      periodEnd: "2026-08-02",
      timeZone: "Asia/Seoul",
      capturedAt: "2026-08-02T12:00:00.000Z",
    },
    tasks: {
      createdCount: 0,
      completedCount: 0,
      completedEstimatedMinutes: 0,
      completedUnestimatedCount: 0,
      outstandingCount: 0,
    },
    projects: {
      progressedCount: 0,
      progressedNames: [],
      completedCount: 0,
      noNextActionCount: 0,
      noNextActionNames: [],
    },
    calendar: { status: "unavailable" as const, busyMinutes: null, taskBlockMinutes: 0 },
    ledger: {
      income: 0,
      expense: 0,
      cashFlow: 0,
      previousComparableExpense: 0,
      expenseDelta: 0,
      expenseChangeRate: null,
    },
  };
}
