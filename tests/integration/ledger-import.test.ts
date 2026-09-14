import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getDb, getPool } from "@/db/client";
import {
  creditCards,
  ledgerClassificationHistory,
  ledgerDuplicateCandidates,
  ledgerEntries,
  ledgerImportTombstones,
  ledgerSettings,
  users,
} from "@/db/schema";
import { DEFAULT_BUDGETS, type LedgerEntry } from "@/modules/ledger/domain";
import { buildLedgerImportIdentity } from "@/modules/ledger/import-identity";
import { creditCardSchema } from "@/modules/ledger/schemas";
import {
  applyLedgerClassificationRules,
  commitLedgerImport,
  createCreditCard,
  createLedgerEntry,
  deleteCreditCard,
  deleteLedgerEntry,
  findExistingLedgerSourceKeys,
  previewLedgerClassificationRules,
  previewLedgerImport,
  readAvailableItems,
  readLedgerState,
  replaceAvailableItems,
  resolveLedgerDuplicateCandidate,
  restoreLedgerImportTombstone,
  saveLedgerSettings,
  scanLedgerDuplicateCandidates,
  updateLedgerEntry,
  updateCreditCard,
} from "@/modules/ledger/repository";

const email = `ledger-import-${randomUUID()}@life-os.local`;
let userId: string;

beforeAll(async () => {
  const [user] = await getDb().insert(users).values({ email }).returning();
  userId = user.id;
  await getDb().insert(ledgerSettings).values({
    userId,
    key: "classificationRules",
    value: [
      {
        id: "rule-cafe",
        keyword: "카페",
        target: "title",
        kind: "expense",
        category: "개인 식비/카페",
        aggregationStatus: "review",
        priority: 10,
        createdAt: "2026-07-14T00:00:00.000Z",
      },
    ],
  });
});

afterAll(async () => {
  await getDb().delete(users).where(eq(users.id, userId));
  await getPool().end();
});

describe("ledger import transaction", () => {
  it("keeps preview read-only and commits exact fingerprints idempotently", async () => {
    const entry = importedEntry({ title: "테스트 카페", date: "2026-07-14", amount: 12_000 });
    const beforeCount = await entriesForUser();
    expect(await findExistingLedgerSourceKeys(userId, [entry.sourceKey!])).toEqual(new Set());

    const preview = await previewLedgerImport(userId, "hyundai-card", batch([entry]));
    expect(preview.entries).toEqual([
      expect.objectContaining({ duplicate: false, suspectedDuplicate: false, ignored: false }),
    ]);
    expect(await entriesForUser()).toHaveLength(beforeCount.length);

    const first = await commitLedgerImport(userId, "hyundai-card", batch([entry]));
    const second = await commitLedgerImport(userId, "hyundai-card", batch([entry]));
    expect(first).toMatchObject({ importedCount: 1, skippedCount: 0 });
    expect(second).toMatchObject({ importedCount: 0, skippedCount: 1 });

    const imported = (await entriesForUser()).find((item) => item.id === entry.id);
    expect(imported).toMatchObject({
      category: "개인 식비/카페",
      aggregationStatus: "review",
      sourceKey: entry.sourceKey,
      classificationSource: "rule",
      fingerprint: entry.fingerprint,
    });
  });

  it("reconciles cancellation rows into tombstones and blocks re-import", async () => {
    const entry = importedEntry({ title: "취소 정합성 상점", date: "2026-07-20", amount: 44_000 });
    await commitLedgerImport(userId, "hyundai-card", batch([entry]));

    const reconciliationBatch = batch([], [{
      sourceKey: entry.sourceKey!,
      fingerprint: entry.fingerprint!,
      title: entry.title,
      amount: entry.amount,
      date: entry.date,
      reason: "cancelled",
    }]);
    const reconciled = await commitLedgerImport(userId, "hyundai-card", reconciliationBatch);
    expect(reconciled).toMatchObject({
      reconciledCount: 1,
      pendingReconciliationCount: 0,
      importedCount: 0,
    });
    expect((await entriesForUser()).some((item) => item.id === entry.id)).toBe(false);

    const [tombstone] = await getDb()
      .select()
      .from(ledgerImportTombstones)
      .where(and(
        eq(ledgerImportTombstones.userId, userId),
        eq(ledgerImportTombstones.sourceKey, entry.sourceKey!),
      ));
    expect(tombstone).toMatchObject({
      reason: "cancelled",
      reconciliationStatus: "matched",
      title: entry.title,
    });
    expect(await restoreLedgerImportTombstone(userId, tombstone.id)).toMatchObject({
      id: tombstone.id,
      restored: false,
    });

    const reimport = await commitLedgerImport(userId, "hyundai-card", batch([entry]));
    expect(reimport).toMatchObject({ importedCount: 0, ignoredCount: 1 });
  });

  it("keeps unmatched refunds pending until the original transaction appears", async () => {
    const entry = importedEntry({ title: "미매칭 환불 상점", date: "2026-07-20", amount: 17_000 });
    const reconciliationBatch = batch([], [{
      sourceKey: entry.sourceKey!,
      fingerprint: entry.fingerprint!,
      title: entry.title,
      amount: entry.amount,
      date: entry.date,
      reason: "refunded",
    }]);

    const preview = await previewLedgerImport(userId, "hyundai-card", reconciliationBatch);
    expect(preview).toMatchObject({ reconciledCount: 0, pendingReconciliationCount: 1 });
    const pending = await commitLedgerImport(userId, "hyundai-card", reconciliationBatch);
    expect(pending).toMatchObject({ reconciledCount: 0, pendingReconciliationCount: 1 });

    const [pendingTombstone] = await getDb()
      .select()
      .from(ledgerImportTombstones)
      .where(and(
        eq(ledgerImportTombstones.userId, userId),
        eq(ledgerImportTombstones.sourceKey, entry.sourceKey!),
      ));
    expect(pendingTombstone).toMatchObject({
      reason: "refunded",
      reconciliationStatus: "pending",
    });

    const laterApproval = await commitLedgerImport(userId, "hyundai-card", batch([entry]));
    expect(laterApproval).toMatchObject({
      importedCount: 0,
      ignoredCount: 1,
      reconciledCount: 1,
    });
    const [matchedTombstone] = await getDb()
      .select()
      .from(ledgerImportTombstones)
      .where(eq(ledgerImportTombstones.id, pendingTombstone.id));
    expect(matchedTombstone.reconciliationStatus).toBe("matched");
  });

  it("keeps user deletions ignored until the tombstone is restored", async () => {
    const entry = importedEntry({ title: "사용자 삭제 상점", date: "2026-07-21", amount: 31_000 });
    await commitLedgerImport(userId, "hyundai-card", batch([entry]));
    expect(await deleteLedgerEntry(userId, entry.id)).toEqual({ id: entry.id });

    const blocked = await commitLedgerImport(userId, "hyundai-card", batch([entry]));
    expect(blocked).toMatchObject({ importedCount: 0, ignoredCount: 1 });
    const [tombstone] = await getDb()
      .select()
      .from(ledgerImportTombstones)
      .where(and(
        eq(ledgerImportTombstones.userId, userId),
        eq(ledgerImportTombstones.sourceKey, entry.sourceKey!),
      ));
    expect(tombstone.reason).toBe("deleted");

    expect(await restoreLedgerImportTombstone(userId, tombstone.id)).toEqual({
      id: tombstone.id,
      restored: true,
    });
    const restoredImport = await commitLedgerImport(userId, "hyundai-card", batch([entry]));
    expect(restoredImport.importedCount).toBe(1);
  });

  it("separates suspected duplicates from exact duplicates for review", async () => {
    const first = importedEntry({
      title: "익명 식료품점",
      date: "2026-07-22",
      amount: 27_500,
      nativeId: `first-${randomUUID()}`,
    });
    const second = importedEntry({
      title: "익명 식료품점",
      date: "2026-07-22",
      amount: 27_500,
      nativeId: `second-${randomUUID()}`,
    });
    await commitLedgerImport(userId, "hyundai-card", batch([first]));
    const preview = await previewLedgerImport(userId, "hyundai-card", batch([second]));
    expect(preview.entries[0]).toMatchObject({
      duplicate: false,
      suspectedDuplicate: true,
      ignored: false,
    });

    const result = await commitLedgerImport(userId, "hyundai-card", batch([second]));
    expect(result).toMatchObject({ importedCount: 1, suspectedDuplicateCount: 1 });
    const state = await readLedgerState(userId, { includeImportReview: true });
    const candidate = state.duplicateCandidates.find(
      (item) => item.candidateEntryId === second.id,
    );
    expect(candidate).toMatchObject({ status: "pending", similarity: 90 });
    expect(state.entries.find((item) => item.id === second.id)?.aggregationStatus).toBe("review");

    expect(await resolveLedgerDuplicateCandidate(userId, candidate!.id, "ignore")).toMatchObject({
      status: "ignored",
    });
    expect((await entriesForUser()).some((item) => item.id === second.id)).toBe(false);
    const [resolved] = await getDb()
      .select()
      .from(ledgerDuplicateCandidates)
      .where(eq(ledgerDuplicateCandidates.id, candidate!.id));
    expect(resolved.status).toBe("ignored");

    const [ignoredTombstone] = await getDb()
      .select()
      .from(ledgerImportTombstones)
      .where(and(
        eq(ledgerImportTombstones.userId, userId),
        eq(ledgerImportTombstones.sourceKey, second.sourceKey!),
      ));
    await restoreLedgerImportTombstone(userId, ignoredTombstone.id);
    expect(await commitLedgerImport(userId, "hyundai-card", batch([second]))).toMatchObject({
      importedCount: 1,
      suspectedDuplicateCount: 1,
    });
    const reopenedState = await readLedgerState(userId, { includeImportReview: true });
    expect(reopenedState.duplicateCandidates.find((item) => item.id === candidate!.id)).toMatchObject({
      status: "pending",
    });

    await deleteLedgerEntry(userId, first.id);
    const afterExistingRemoval = await entriesForUser();
    const remainingCandidate = afterExistingRemoval.find((item) => item.id === second.id);
    expect(remainingCandidate?.aggregationStatus).toBe("included");
    const duplicateKeyBeforeTitleEdit = remainingCandidate?.duplicateKey;
    await updateLedgerEntry(userId, second.id, { title: "익명 식료품점 수정" });
    expect((await entriesForUser()).find((item) => item.id === second.id)?.duplicateKey)
      .not.toBe(duplicateKeyBeforeTitleEdit);
  });

  it("closes a duplicate candidate when an identity field changes", async () => {
    const first = importedEntry({
      title: "수정 전 중복 상점",
      date: "2026-07-28",
      amount: 19_000,
      nativeId: `stale-first-${randomUUID()}`,
    });
    const second = importedEntry({
      title: "수정 전 중복 상점",
      date: "2026-07-28",
      amount: 19_000,
      nativeId: `stale-second-${randomUUID()}`,
    });
    await commitLedgerImport(userId, "hyundai-card", batch([first, second]));
    const before = await readLedgerState(userId, { includeImportReview: true });
    const candidate = before.duplicateCandidates.find(
      (item) => item.candidateEntryId === second.id,
    );
    expect(candidate).toBeTruthy();

    await updateLedgerEntry(userId, second.id, { title: "수정 후 별도 상점" });

    const after = await readLedgerState(userId, { includeImportReview: true });
    expect(after.duplicateCandidates.some((item) => item.id === candidate!.id)).toBe(false);
    expect(after.entries.find((item) => item.id === second.id)).toMatchObject({
      title: "수정 후 별도 상점",
      aggregationStatus: "included",
    });
    const [staleCandidate] = await getDb()
      .select()
      .from(ledgerDuplicateCandidates)
      .where(eq(ledgerDuplicateCandidates.id, candidate!.id));
    expect(staleCandidate.status).toBe("stale");
    expect(await resolveLedgerDuplicateCandidate(userId, candidate!.id, "ignore")).toBeNull();
    expect((await entriesForUser()).some((item) => item.id === second.id)).toBe(true);
  });

  it("does not mark an entry as manually classified when classification values are unchanged", async () => {
    const entry = importedEntry({ title: "메모 전용 수정 상점", date: "2026-07-29", amount: 13_000 });
    await commitLedgerImport(userId, "hyundai-card", batch([entry]));
    const before = (await entriesForUser()).find((item) => item.id === entry.id)!;

    await updateLedgerEntry(userId, entry.id, {
      memo: "사용자 메모만 변경",
      category: before.category as LedgerEntry["category"],
      aggregationStatus: before.aggregationStatus as LedgerEntry["aggregationStatus"],
      paymentMethod: before.paymentMethod as LedgerEntry["paymentMethod"],
    });

    const after = (await entriesForUser()).find((item) => item.id === entry.id)!;
    expect(after).toMatchObject({
      memo: "사용자 메모만 변경",
      classificationSource: before.classificationSource,
    });
    const history = await getDb()
      .select()
      .from(ledgerClassificationHistory)
      .where(and(
        eq(ledgerClassificationHistory.userId, userId),
        eq(ledgerClassificationHistory.entryId, entry.id),
      ));
    expect(history).toHaveLength(0);
  });

  it("previews retroactive rules while preserving manual classifications", async () => {
    const manual = importedEntry({ title: "보존 분류 상점", date: "2026-07-23", amount: 10_000 });
    const retroactive = importedEntry({ title: "소급 분류 상점", date: "2026-07-24", amount: 20_000 });
    const legacy = importedEntry({ title: "legacy 소급 상점", date: "2026-07-25", amount: 30_000 });
    await commitLedgerImport(userId, "hyundai-card", batch([manual, retroactive, legacy]));
    await updateLedgerEntry(userId, manual.id, { category: "개인 생활비" });
    await getDb()
      .update(ledgerEntries)
      .set({ classificationSource: "legacy" })
      .where(and(eq(ledgerEntries.userId, userId), eq(ledgerEntries.id, legacy.id)));

    await saveLedgerSettings(userId, {
      cashReserve: 0,
      budgets: { ...DEFAULT_BUDGETS },
      budgetExcludedCategories: [],
      merchantAliases: [],
      classificationRules: [
        {
          id: "rule-preserved",
          keyword: "보존 분류",
          target: "title",
          kind: "expense",
          category: "의료비",
          aggregationStatus: "included",
          priority: 100,
          createdAt: "2026-08-01T00:00:00.000Z",
        },
        {
          id: "rule-retroactive",
          keyword: "소급 분류",
          target: "title",
          kind: "expense",
          category: "교통비",
          aggregationStatus: "excluded",
          priority: 90,
          createdAt: "2026-08-01T00:00:01.000Z",
        },
        {
          id: "rule-legacy",
          keyword: "legacy 소급",
          target: "title",
          kind: "expense",
          category: "공용 생활비",
          aggregationStatus: "included",
          priority: 80,
          createdAt: "2026-08-01T00:00:02.000Z",
        },
      ],
    });

    const safePreview = await previewLedgerClassificationRules(userId, false);
    expect(safePreview.changes.map((item) => item.id)).toContain(retroactive.id);
    expect(safePreview.changes.map((item) => item.id)).not.toContain(manual.id);
    expect(safePreview.changes.map((item) => item.id)).not.toContain(legacy.id);
    const legacyPreview = await previewLedgerClassificationRules(userId, true);
    expect(legacyPreview.changes.map((item) => item.id)).toContain(legacy.id);
    expect(legacyPreview.changes.map((item) => item.id)).not.toContain(manual.id);

    expect(await applyLedgerClassificationRules(userId, safePreview.previewToken, false)).toEqual([
      retroactive.id,
    ]);
    const remainingLegacyPreview = await previewLedgerClassificationRules(userId, true);
    expect(await applyLedgerClassificationRules(
      userId,
      remainingLegacyPreview.previewToken,
      true,
    )).toEqual([legacy.id]);
    const rows = await entriesForUser();
    expect(rows.find((item) => item.id === manual.id)).toMatchObject({
      category: "개인 생활비",
      classificationSource: "manual",
    });
    expect(rows.find((item) => item.id === retroactive.id)).toMatchObject({
      category: "교통비",
      aggregationStatus: "excluded",
      classificationSource: "rule",
      classificationRuleId: "rule-retroactive",
    });
    expect(rows.find((item) => item.id === legacy.id)).toMatchObject({
      category: "공용 생활비",
      classificationSource: "rule",
      classificationRuleId: "rule-legacy",
    });
    const history = await getDb()
      .select()
      .from(ledgerClassificationHistory)
      .where(and(
        eq(ledgerClassificationHistory.userId, userId),
        eq(ledgerClassificationHistory.entryId, manual.id),
      ));
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ reason: "manual" });
  });

  it("rejects a retroactive apply when rules changed after preview", async () => {
    const entry = importedEntry({ title: "토큰 검증 상점", date: "2026-07-30", amount: 21_000 });
    await commitLedgerImport(userId, "hyundai-card", batch([entry]));
    const baseSettings = await readLedgerState(userId);
    const rule = {
      id: "rule-token",
      keyword: "토큰 검증",
      target: "title" as const,
      kind: "expense" as const,
      category: "교통비" as const,
      aggregationStatus: "included" as const,
      priority: 1_000,
      createdAt: "2026-08-02T00:00:00.000Z",
    };
    await saveLedgerSettings(userId, {
      cashReserve: baseSettings.cashReserve,
      budgets: baseSettings.budgets,
      budgetExcludedCategories: baseSettings.budgetExcludedCategories,
      merchantAliases: baseSettings.merchantAliases,
      classificationRules: [rule],
    });
    const preview = await previewLedgerClassificationRules(userId, false);
    expect(preview.changes.map((change) => change.id)).toContain(entry.id);

    await saveLedgerSettings(userId, {
      cashReserve: baseSettings.cashReserve,
      budgets: baseSettings.budgets,
      budgetExcludedCategories: baseSettings.budgetExcludedCategories,
      merchantAliases: baseSettings.merchantAliases,
      classificationRules: [{ ...rule, category: "의료비" }],
    });

    await expect(
      applyLedgerClassificationRules(userId, preview.previewToken, false),
    ).rejects.toMatchObject({
      status: 409,
      code: "LEDGER_CLASSIFICATION_PREVIEW_STALE",
    });
    expect((await entriesForUser()).find((item) => item.id === entry.id)).toMatchObject({
      classificationSource: "parser",
    });
  });

  it("uses merchant aliases while scanning existing entries and excludes new candidates", async () => {
    const current = await readLedgerState(userId);
    await saveLedgerSettings(userId, {
      cashReserve: current.cashReserve,
      budgets: current.budgets,
      budgetExcludedCategories: current.budgetExcludedCategories,
      classificationRules: current.classificationRules,
      merchantAliases: [
        {
          id: "alias-starbucks-en",
          alias: "starbucks korea",
          canonical: "스타벅스",
          priority: 20,
          createdAt: "2026-08-01T00:00:00.000Z",
        },
        {
          id: "alias-starbucks-ko",
          alias: "스타벅스",
          canonical: "스타벅스",
          priority: 10,
          createdAt: "2026-08-01T00:00:01.000Z",
        },
      ],
    });
    const firstId = `manual-${randomUUID()}`;
    const secondId = `manual-${randomUUID()}`;
    for (const [id, title] of [[firstId, "STARBUCKS KOREA 1234"], [secondId, "스타벅스 강남"]]) {
      await createLedgerEntry(userId, {
        id,
        title,
        amount: 6_500,
        kind: "expense",
        cadence: "variable",
        category: "개인 식비/카페",
        date: "2026-07-25",
        repeat: "none",
        account: "현금",
        settled: true,
        paymentMethod: "cash",
        aggregationStatus: "included",
        source: "manual",
      });
    }

    expect((await scanLedgerDuplicateCandidates(userId)).createdCount).toBeGreaterThanOrEqual(1);
    const state = await readLedgerState(userId, { includeImportReview: true });
    const [existingId, candidateId] = [firstId, secondId].sort();
    const candidate = state.duplicateCandidates.find(
      (item) => item.existingEntryId === existingId && item.candidateEntryId === candidateId,
    );
    expect(candidate).toBeTruthy();
    expect(state.entries.find((entry) => entry.id === candidateId)).toMatchObject({
      canonicalMerchant: "스타벅스",
      aggregationStatus: "review",
    });
    await resolveLedgerDuplicateCandidate(userId, candidate!.id, "keep");
    expect((await entriesForUser()).find((entry) => entry.id === candidateId)?.aggregationStatus)
      .toBe("included");
  });

  it("persists card payment days for ledger and manual cashflow items", async () => {
    const entryId = `card-payment-day-${randomUUID()}`;
    await createLedgerEntry(userId, {
      id: entryId,
      title: "카드 결제일 저장 테스트",
      amount: 32_000,
      kind: "expense",
      cadence: "fixed",
      category: "개인 고정지출",
      date: "2026-08-05",
      repeat: "monthly",
      occurrenceDay: 5,
      account: "테스트 카드",
      settled: false,
      paymentMethod: "credit-card",
      cardPaymentDay: 25,
      aggregationStatus: "included",
      source: "manual",
    });

    expect((await readLedgerState(userId)).entries.find((entry) => entry.id === entryId))
      .toMatchObject({ paymentMethod: "credit-card", cardPaymentDay: 25 });

    await updateLedgerEntry(userId, entryId, { cardPaymentDay: 27 });
    expect((await readLedgerState(userId)).entries.find((entry) => entry.id === entryId))
      .toMatchObject({ paymentMethod: "credit-card", cardPaymentDay: 27 });

    const availableItemId = `available-card-${randomUUID()}`;
    await replaceAvailableItems(userId, [{
      id: availableItemId,
      date: "2026-08-09",
      name: "수동 카드 지출",
      amount: 18_000,
      kind: "expense",
      paymentMethod: "credit-card",
      cardPaymentDay: 22,
    }]);

    expect(await readAvailableItems(userId)).toEqual([
      expect.objectContaining({
        id: availableItemId,
        paymentMethod: "credit-card",
        cardPaymentDay: 22,
      }),
    ]);
  });

  it("persists registered card schedules and protects cards that are still linked", async () => {
    const card = await createCreditCard(userId, {
      name: `통합 테스트 카드-${randomUUID()}`,
      statementClosingDay: 25,
      paymentDay: 14,
    });
    const entryId = `registered-card-entry-${randomUUID()}`;
    const availableItemId = `registered-card-available-${randomUUID()}`;

    await createLedgerEntry(userId, {
      id: entryId,
      title: "등록 카드 연결 테스트",
      amount: 41_000,
      kind: "expense",
      cadence: "fixed",
      category: "개인 고정지출",
      date: "2026-08-26",
      repeat: "monthly",
      occurrenceDay: 26,
      account: card.name,
      settled: false,
      paymentMethod: "credit-card",
      creditCardId: card.id,
      aggregationStatus: "included",
      source: "manual",
    });
    await replaceAvailableItems(userId, [{
      id: availableItemId,
      date: "2026-08-20",
      name: "등록 카드 수동 지출",
      amount: 9_000,
      kind: "expense",
      paymentMethod: "credit-card",
      creditCardId: card.id,
    }]);

    const state = await readLedgerState(userId);
    expect(state.creditCards).toContainEqual(card);
    expect(state.entries.find((entry) => entry.id === entryId))
      .toMatchObject({ creditCardId: card.id, cardPaymentDay: null });
    expect(await readAvailableItems(userId)).toEqual([
      expect.objectContaining({ id: availableItemId, creditCardId: card.id }),
    ]);
    await expect(deleteCreditCard(userId, card.id)).rejects.toMatchObject({
      status: 409,
      code: "CREDIT_CARD_IN_USE",
    });
    await expect(
      getDb().delete(creditCards).where(eq(creditCards.id, card.id)),
    ).rejects.toMatchObject({ cause: { code: "23503" } });
    expect((await readLedgerState(userId)).entries.find((entry) => entry.id === entryId))
      .toMatchObject({ creditCardId: card.id });

    expect(await updateCreditCard(userId, card.id, {
      statementClosingDay: 27,
      paymentDay: 18,
    })).toMatchObject({ statementClosingDay: 27, paymentDay: 18 });

    await deleteLedgerEntry(userId, entryId);
    await replaceAvailableItems(userId, []);
    await expect(deleteCreditCard(userId, card.id)).resolves.toEqual({ id: card.id });
  });

  it("keeps the product identity when a registered card is renamed", async () => {
    const card = await createCreditCard(userId, {
      name: "Z work Edition2",
      catalogCardId: "hyundai-z-work-edition2",
      statementClosingDay: 25,
      paymentDay: 14,
    });
    try {
      expect(await updateCreditCard(userId, card.id, { name: "출근용 카드" })).toMatchObject({
        id: card.id,
        name: "출근용 카드",
        catalogCardId: "hyundai-z-work-edition2",
        statementClosingDay: 25,
        paymentDay: 14,
      });
      expect((await readLedgerState(userId)).creditCards.find((item) => item.id === card.id))
        .toMatchObject({ catalogCardId: "hyundai-z-work-edition2" });
    } finally {
      await deleteCreditCard(userId, card.id);
    }
  });

  it("preserves an unambiguous legacy product on rename without inferring from a new alias", async () => {
    const legacy = await createCreditCard(userId, {
      name: " z WORK edition2 ",
      statementClosingDay: 25,
      paymentDay: 14,
    });
    const custom = await createCreditCard(userId, {
      name: `일반 카드-${randomUUID()}`,
      statementClosingDay: 20,
      paymentDay: 12,
    });
    try {
      expect(legacy.catalogCardId).toBeNull();
      expect(await updateCreditCard(userId, legacy.id, { name: "옛 카드 별칭" })).toMatchObject({
        catalogCardId: "hyundai-z-work-edition2",
        statementClosingDay: 25,
        paymentDay: 14,
      });
      expect(await updateCreditCard(userId, custom.id, { name: "SmileCard Edition2" }))
        .toMatchObject({ catalogCardId: null });
    } finally {
      await deleteCreditCard(userId, legacy.id);
      await deleteCreditCard(userId, custom.id);
    }
  });

  it("does not guess a legacy identity from ambiguous names or an already claimed product", async () => {
    const rows = await getDb().insert(creditCards).values([
      { userId, name: "Z work Edition2", statementClosingDay: 25, paymentDay: 14 },
      { userId, name: " z WORK edition2 ", statementClosingDay: 20, paymentDay: 12 },
      { userId, name: "SmileCard Edition2", statementClosingDay: 20, paymentDay: 12 },
      { userId, name: "쇼핑용 별칭", catalogCardId: "hyundai-smilecard-edition2", statementClosingDay: 25, paymentDay: 14 },
    ]).returning();
    try {
      expect(await updateCreditCard(userId, rows[0].id, { name: "모호한 카드 별칭" }))
        .toMatchObject({ catalogCardId: null });
      expect(await updateCreditCard(userId, rows[2].id, { name: "이미 등록된 상품의 옛 카드" }))
        .toMatchObject({ catalogCardId: null });
      expect((await readLedgerState(userId)).creditCards.find((item) => item.id === rows[3].id))
        .toMatchObject({ catalogCardId: "hyundai-smilecard-edition2", paymentDay: 14 });
    } finally {
      for (const card of rows) await deleteCreditCard(userId, card.id);
    }
  });

  it("rejects racing product registrations without overwriting billing dates and isolates users", async () => {
    const catalogCardId = "hyundai-naver";
    const [stranger] = await getDb().insert(users).values({
      email: `catalog-card-stranger-${randomUUID()}@life-os.local`,
    }).returning();
    try {
      const outcomes = await Promise.allSettled([
        createCreditCard(userId, { name: "네이버 카드 A", catalogCardId, statementClosingDay: 25, paymentDay: 14 }),
        createCreditCard(userId, { name: "네이버 카드 B", catalogCardId, statementClosingDay: 20, paymentDay: 12 }),
      ]);
      const successful = outcomes.filter((outcome) => outcome.status === "fulfilled");
      const rejected = outcomes.filter((outcome) => outcome.status === "rejected");
      expect(successful).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      expect(rejected[0].reason).toMatchObject({ status: 409, code: "CREDIT_CARD_CATALOG_CONFLICT" });
      const saved = successful[0].value;

      await expect(createCreditCard(userId, {
        name: "네이버 카드 재등록",
        catalogCardId,
        statementClosingDay: 31,
        paymentDay: 1,
      })).rejects.toMatchObject({ status: 409, code: "CREDIT_CARD_CATALOG_CONFLICT" });
      expect((await readLedgerState(userId)).creditCards.filter((card) => card.catalogCardId === catalogCardId))
        .toEqual([saved]);
      expect(await createCreditCard(stranger.id, {
        name: saved.name,
        catalogCardId,
        statementClosingDay: 31,
        paymentDay: 1,
      })).toMatchObject({ catalogCardId, statementClosingDay: 31, paymentDay: 1 });
    } finally {
      await getDb().delete(creditCards).where(and(eq(creditCards.userId, userId), eq(creditCards.catalogCardId, catalogCardId)));
      await getDb().delete(users).where(eq(users.id, stranger.id));
    }
  });

  it("validates catalog IDs and serializes concurrent one-time adoption", async () => {
    const input = { name: `상품 유효성 카드-${randomUUID()}`, statementClosingDay: 25, paymentDay: 14 };
    expect(creditCardSchema.safeParse({ ...input, catalogCardId: "unknown-card" }).success).toBe(false);
    await expect(createCreditCard(userId, { ...input, catalogCardId: "unknown-card" }))
      .rejects.toMatchObject({ status: 400, code: "CREDIT_CARD_CATALOG_INVALID" });
    await expect(getDb().insert(creditCards).values({ userId, ...input, catalogCardId: "unknown-card" }))
      .rejects.toMatchObject({ cause: { code: "23514" } });

    const card = await createCreditCard(userId, input);
    try {
      const outcomes = await Promise.allSettled([
        updateCreditCard(userId, card.id, { catalogCardId: "hyundai-nexon" }),
        updateCreditCard(userId, card.id, { catalogCardId: "hyundai-zero-edition2-discount" }),
      ]);
      const successful = outcomes.filter((outcome) => outcome.status === "fulfilled");
      const rejected = outcomes.filter((outcome) => outcome.status === "rejected");
      expect(successful).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      expect(rejected[0].reason).toMatchObject({ status: 400, code: "CREDIT_CARD_CATALOG_IMMUTABLE" });
      const adopted = successful[0].value!;
      await expect(updateCreditCard(userId, card.id, { catalogCardId: null, paymentDay: 1 }))
        .rejects.toMatchObject({ status: 400, code: "CREDIT_CARD_CATALOG_IMMUTABLE" });
      expect(await updateCreditCard(userId, card.id, { catalogCardId: adopted.catalogCardId, name: "상품 유지 별칭" }))
        .toMatchObject({ catalogCardId: adopted.catalogCardId, statementClosingDay: 25, paymentDay: 14 });
    } finally {
      await deleteCreditCard(userId, card.id);
    }
  });

  it("rejects another user's card for ledger and available-cash assignments", async () => {
    const [stranger] = await getDb().insert(users).values({
      email: `ledger-card-stranger-${randomUUID()}@life-os.local`,
    }).returning();
    const foreignCard = await createCreditCard(stranger.id, {
      name: `타인 카드-${randomUUID()}`,
      statementClosingDay: 20,
      paymentDay: 12,
    });
    const baselineItemId = `owner-baseline-${randomUUID()}`;

    try {
      await expect(createLedgerEntry(userId, {
        id: `foreign-card-entry-${randomUUID()}`,
        title: "타인 카드 연결 거부",
        amount: 10_000,
        kind: "expense",
        cadence: "fixed",
        category: "개인 고정지출",
        date: "2026-08-20",
        repeat: "monthly",
        occurrenceDay: 20,
        account: foreignCard.name,
        settled: false,
        paymentMethod: "credit-card",
        creditCardId: foreignCard.id,
        aggregationStatus: "included",
        source: "manual",
      })).rejects.toMatchObject({ status: 400, code: "CREDIT_CARD_NOT_FOUND" });

      await replaceAvailableItems(userId, [{
        id: baselineItemId,
        date: "2026-08-20",
        name: "소유자 기준 항목",
        amount: 5_000,
        kind: "expense",
        paymentMethod: "cash",
      }]);
      await expect(replaceAvailableItems(userId, [{
        id: `foreign-card-available-${randomUUID()}`,
        date: "2026-08-21",
        name: "타인 카드 수동 지출",
        amount: 7_000,
        kind: "expense",
        paymentMethod: "credit-card",
        creditCardId: foreignCard.id,
      }])).rejects.toMatchObject({ status: 400, code: "CREDIT_CARD_NOT_FOUND" });
      expect(await readAvailableItems(userId)).toEqual([
        expect.objectContaining({ id: baselineItemId, paymentMethod: "cash" }),
      ]);
    } finally {
      await replaceAvailableItems(userId, []);
      await getDb().delete(users).where(eq(users.id, stranger.id));
    }
  });

  it("leaves a duplicate pair closed once the user keeps both entries", async () => {
    const first = importedEntry({
      title: "같은 날 두 번 결제한 카페",
      date: "2026-07-25",
      amount: 4_800,
      nativeId: `keep-first-${randomUUID()}`,
    });
    const second = importedEntry({
      title: "같은 날 두 번 결제한 카페",
      date: "2026-07-25",
      amount: 4_800,
      nativeId: `keep-second-${randomUUID()}`,
    });
    await commitLedgerImport(userId, "hyundai-card", batch([first]));
    await commitLedgerImport(userId, "hyundai-card", batch([second]));

    const pending = (await readLedgerState(userId, { includeImportReview: true }))
      .duplicateCandidates.find((item) => item.candidateEntryId === second.id);
    expect(pending).toMatchObject({ status: "pending" });
    expect(await resolveLedgerDuplicateCandidate(userId, pending!.id, "keep")).toMatchObject({
      status: "kept",
    });
    expect((await entriesForUser()).find((item) => item.id === second.id)?.aggregationStatus)
      .toBe("included");

    await scanLedgerDuplicateCandidates(userId);

    const [candidateAfterScan] = await getDb()
      .select()
      .from(ledgerDuplicateCandidates)
      .where(eq(ledgerDuplicateCandidates.id, pending!.id));
    expect(candidateAfterScan.status).toBe("kept");
    expect((await entriesForUser()).find((item) => item.id === second.id)?.aggregationStatus)
      .toBe("included");
  });

  it("links imported card transactions to the matching registered card", async () => {
    const card = await createCreditCard(userId, {
      name: "현대카드 M Test",
      statementClosingDay: 31,
      paymentDay: 14,
    });
    try {
      const entry = importedEntry({
        title: "카드 연결 대상 가맹점",
        date: "2026-03-05",
        amount: 32_000,
        nativeId: `card-link-${randomUUID()}`,
      });
      await commitLedgerImport(userId, "hyundai-card", batch([entry]));

      expect((await entriesForUser()).find((item) => item.id === entry.id)).toMatchObject({
        creditCardId: card.id,
        cardPaymentDay: null,
      });
    } finally {
      await getDb().delete(ledgerEntries).where(eq(ledgerEntries.userId, userId));
      await deleteCreditCard(userId, card.id);
    }
  });
});

function importedEntry(input: {
  title: string;
  date: string;
  amount: number;
  nativeId?: string;
}): LedgerEntry {
  const nativeId = input.nativeId ?? randomUUID();
  const sourceKey = `hyundai-card:${input.date}:12:30:M Test:${input.title}:${input.amount}:${nativeId}`;
  const identity = buildLedgerImportIdentity({
    source: "hyundai-card",
    account: "현대카드 M Test",
    date: input.date,
    transactionTime: "12:30",
    title: input.title,
    amount: input.amount,
    kind: "expense",
    nativeId,
    summary: "일시불",
  });
  return {
    id: `hyundai-${randomUUID()}`,
    title: input.title,
    amount: input.amount,
    kind: "expense",
    cadence: "variable",
    category: "기타",
    date: input.date,
    repeat: "none",
    account: "현대카드 M Test",
    memo: `승인번호 ${nativeId}`,
    settled: true,
    paymentMethod: "credit-card",
    aggregationStatus: "included",
    source: "hyundai-card",
    sourceKey,
    ...identity,
    canonicalMerchant: input.title,
    classificationSource: "parser",
    classificationConfidence: 30,
    sourceFileName: "fixture.html",
  };
}

function batch(
  entries: LedgerEntry[],
  reconciliations: Array<{
    sourceKey: string;
    fingerprint: string;
    title: string;
    amount: number;
    date: string;
    reason: "cancelled" | "refunded";
  }> = [],
) {
  return {
    fileName: "fixture.html",
    statementName: "현대카드 익명 fixture",
    latestApprovedDate: "2026-07-24",
    entries,
    reconciliations,
    fileHash: "fixture-file-hash",
    parserVersion: "2026-08-v4",
  };
}

function entriesForUser() {
  return getDb().select().from(ledgerEntries).where(eq(ledgerEntries.userId, userId));
}
