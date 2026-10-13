import { randomUUID } from "node:crypto";

import { and, eq, inArray, sql } from "drizzle-orm";
import { Client } from "pg";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getDb, getPool } from "@/db/client";
import { availableItems, creditCards, ledgerClassificationHistory, ledgerDuplicateCandidates, ledgerEntries, users } from "@/db/schema";
import { buildCashflowProjection } from "@/modules/ledger/cashflow";
import { buildLedgerAnalytics, getLedgerReconciliation, getOccurrences, type LedgerEntry } from "@/modules/ledger/domain";
import { buildLedgerImportIdentity } from "@/modules/ledger/import-identity";
import type { LedgerImportBatch } from "@/modules/ledger/imports";
import { getLedgerAnalyticsReadPeriod } from "@/modules/ledger/read-period";
import { commitLedgerImport, readLedgerPeriodState, readLedgerState, updateLedgerEntriesBulk } from "@/modules/ledger/repository";

let ownerId: string;
let strangerId: string;
const createdUserIds = new Set<string>();

beforeEach(async () => {
  ownerId = randomUUID();
  strangerId = randomUUID();
  await getDb().insert(users).values([ownerId, strangerId].map((id) => ({
    id, email: `ledger-performance-${id}@life-os.test`,
  })));
  createdUserIds.add(ownerId);
  createdUserIds.add(strangerId);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await getDb().delete(users).where(inArray(users.id, [...createdUserIds]));
  createdUserIds.clear();
});

afterAll(async () => {
  if (createdUserIds.size > 0) await getDb().delete(users).where(inArray(users.id, [...createdUserIds]));
  await getPool().end();
});

describe("period ledger reads", () => {
  it("aggregates default no-history suggestions by raw merchant and preserves Unicode and legacy history names", async () => {
    await getDb().execute(sql`
      insert into ledger_entries (user_id, id, title, amount, kind, cadence, category, date, repeat, account)
      select ${ownerId}::uuid, 'history-' || n, '반복 가맹점', 1000, 'expense', 'variable', '개인 생활비',
        '2020-01-01'::date, 'none', 'KB 계좌'
      from generate_series(1, 10000) as n
    `);
    await insertEntries(ownerId, [
      entry("unicode-a", { title: "Ｆｏｏ™！", category: "개인 생활비", date: "2020-01-02" }),
      entry("unicode-b", { title: "FOOtm", category: "개인 생활비", date: "2020-01-02" }),
      entry("parser", { title: "반복 가맹점", category: "개인 생활비", classificationSource: "parser", date: "2020-01-03" }),
      entry("uncategorized", { title: "반복 가맹점", date: "2020-01-03" }),
    ]);
    const period = getLedgerAnalyticsReadPeriod("2026-10");
    const measured = await captureQueries(() => getDb().transaction((tx) => readLedgerPeriodState(ownerId, period, {}, tx, true)));
    const full = await readLedgerState(ownerId);
    expect(measured.result.entries).toEqual([]);
    expect(measured.result.classificationSuggestions).toEqual(full.classificationSuggestions);
    expect(measured.result.classificationSuggestions).toEqual(expect.arrayContaining([
      expect.objectContaining({ merchantKey: "반복가맹점", sampleCount: 10_000, paymentMethod: "bank-account" }),
      expect.objectContaining({ merchantKey: "footm", merchantName: "FOOtm", sampleCount: 2 }),
    ]));
    const groupedQueryIndex = measured.queries.findIndex((query) => query.includes('"classification_sources"'));
    expect(groupedQueryIndex).toBeGreaterThanOrEqual(0);
    expect(measured.queryRowCounts[groupedQueryIndex]).toBe(3);
    expect(measured.queryRowCounts.reduce((sum, count) => sum + count, 0)).toBe(3);

    // Legacy history can need names from uncategorized transactions and from raw
    // names whose Unicode-normalized key was never stored on the source entry.
    await insertEntries(ownerId, [
      entry("stored-a", { title: "새 별명", canonicalMerchant: "최신 이름", merchantKey: "Legacy-Key", date: "2020-02-02" }),
      entry("stored-b", { title: "옛 별명", canonicalMerchant: "오래된 이름", merchantKey: "Legacy-Key", date: "2020-02-01" }),
    ]);
    await getDb().insert(ledgerClassificationHistory).values([
      ["unicode-a", "footm"], ["unicode-b", "footm"], ["stored-a", "Legacy-Key"], ["stored-b", "Legacy-Key"],
    ].map(([entryId, merchantKey]) => ({
      userId: ownerId, entryId, merchantKey, reason: "manual", beforeValue: {},
      afterValue: { category: "개인 생활비", aggregationStatus: "included", paymentMethod: "bank-account" },
    })));
    const legacy = await captureQueries(() => getDb().transaction((tx) => readLedgerPeriodState(ownerId, period, {}, tx, true)));
    const legacyFull = await readLedgerState(ownerId);
    expect(legacy.result.classificationSuggestions).toEqual(legacyFull.classificationSuggestions);
    expect(legacy.result.classificationSuggestions).toEqual(expect.arrayContaining([
      expect.objectContaining({ merchantKey: "Legacy-Key", merchantName: "오래된 이름", sampleCount: 2 }),
      expect.objectContaining({ merchantKey: "footm", merchantName: "FOOtm", sampleCount: 2 }),
    ]));
    const namesQueryIndex = legacy.queries.findIndex((query) => query.includes('"historical_merchants"'));
    expect(namesQueryIndex).toBeGreaterThanOrEqual(0);
    expect(legacy.queryRowCounts[namesQueryIndex]).toBeLessThanOrEqual(7);
    expect(legacy.queryRowCounts.reduce((sum, count) => sum + count, 0)).toBeLessThan(20);
  });

  it("keeps analytics, card cashflow and boundary reconciliation equivalent without transferring 10,000 old transactions", async () => {
    const cardId = randomUUID();
    await getDb().insert(creditCards).values({
      id: cardId, userId: ownerId, name: "결제일 테스트", statementClosingDay: 10, paymentDay: 25,
    });
    const entries = [
      entry("monthly", { title: "월 고정", date: "2020-01-13", repeat: "monthly", occurrenceDay: 13, cadence: "fixed", creditCardId: cardId, paymentMethod: "credit-card" }),
      entry("boundary-actual", { title: "월 고정 실제", date: "2026-09-14", amount: 10_010, creditCardId: cardId, paymentMethod: "credit-card", recurringEntryId: "monthly", recurringOccurrenceDate: "2026-09-13", recurringDecision: "matched" }),
      entry("auto-schedule", { title: "자동 연결", date: "2020-01-22", repeat: "monthly", occurrenceDay: 22, cadence: "fixed" }),
      entry("auto-actual", { title: "자동 연결", date: "2026-09-22" }),
      entry("separate-schedule", { date: "2020-01-07", repeat: "monthly", occurrenceDay: 7, cadence: "fixed" }),
      entry("separate-actual", { date: "2026-09-07", recurringEntryId: "separate-schedule", recurringOccurrenceDate: "2026-09-07", recurringDecision: "separate" }),
      entry("daily", { date: "2026-09-09", endDate: "2026-09-23", repeat: "daily", amount: 100 }),
      entry("installment", { date: "2026-01-31", amount: 120_001, paymentMethod: "credit-card", creditCardId: cardId, installment: { totalAmount: 120_001, totalMonths: 12 } }),
      entry("loan", { date: "2025-01-15", repeat: "monthly", occurrenceDay: 15, cadence: "fixed", category: "대출", loan: { principalAmount: 3_600_000, annualInterestRate: 5, monthlyPaymentAmount: 110_000, totalPaymentMonths: 36, paymentDay: 15 } }),
      entry("previous-statement", { date: "2026-08-11", paymentMethod: "credit-card", creditCardId: cardId }),
      entry("trend-start", { date: "2026-03-14", kind: "income" }),
      entry("custom-period", { date: "2026-02-28", kind: "income" }),
    ];
    await insertEntries(ownerId, entries);
    await insertEntries(strangerId, [entry("foreign", { date: "2026-09-21", amount: 2_000_000 })]);

    // The custom period is deliberately reversed; its oldest date precedes the trend.
    const period = getLedgerAnalyticsReadPeriod("2026-09", "2026-03-02", "2026-02-28");
    const before = await readLedgerPeriodState(ownerId, period, { includeClassificationSuggestions: false });
    await getDb().execute(sql`
      insert into ledger_entries (user_id, id, title, amount, kind, cadence, category, date, repeat, account)
      select ${ownerId}::uuid, 'old-' || n, '이전 거래 ' || n, 1000, 'expense', 'variable', '기타',
        '2020-01-01'::date, 'none', '계좌'
      from generate_series(1, 10000) as n
    `);
    const bounded = await readLedgerPeriodState(ownerId, period, { includeClassificationSuggestions: false });
    const full = await readLedgerState(ownerId, { includeClassificationSuggestions: false });

    expect(bounded).toEqual(before);
    expect(JSON.stringify(bounded).length).toBe(JSON.stringify(before).length);
    expect(full.entries).toHaveLength(entries.length + 10_000);
    expect(buildLedgerAnalytics(bounded, "2026-09", "2026-03-02", "2026-02-28"))
      .toEqual(buildLedgerAnalytics(full, "2026-09", "2026-03-02", "2026-02-28"));

    const todayPeriod = getLedgerAnalyticsReadPeriod("2026-10");
    const todayState = await readLedgerPeriodState(ownerId, todayPeriod, { includeClassificationSuggestions: false });
    const project = (state: typeof full) => buildCashflowProjection({ state, items: [], startDate: "2026-09-22", endDate: "2026-10-13" });
    expect(project(todayState)).toEqual(project(full));
    expect(project(todayState).rows).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "previous-statement", eventType: "card-payment", date: "2026-09-25" }),
    ]));
    expect(buildLedgerAnalytics(todayState, "2026-10")).toEqual(buildLedgerAnalytics(full, "2026-10"));

    const weekly = await readLedgerPeriodState(ownerId, { startDate: "2026-09-07", endDate: "2026-09-13" }, { includeClassificationSuggestions: false });
    expect(getLedgerReconciliation(weekly.entries, "2026-09-07", "2026-09-13", weekly.creditCards))
      .toEqual(getLedgerReconciliation(full.entries, "2026-09-07", "2026-09-13", full.creditCards));
    expect(getOccurrences(weekly.entries, "2026-09-07", "2026-09-13", weekly.creditCards).some((row) => row.id === "monthly"))
      .toBe(false);
    expect(weekly.entries.some((row) => row.id === "foreign")).toBe(false);
  });

  it("retains all-history classification suggestions and out-of-period duplicate summaries separately", async () => {
    await insertEntries(ownerId, [
      entry("old-classification-1", { title: "오래된 상점", merchantKey: "오래된상점", date: "2020-01-01", category: "개인 생활비", paymentMethod: null }),
      entry("old-classification-2", { title: "오래된 상점", merchantKey: "오래된상점", date: "2020-01-02", category: "개인 생활비", paymentMethod: null }),
    ]);
    const original = importedEntry("duplicate-original", { date: "2020-02-03", title: "이전 의심 거래" });
    const candidate = importedEntry("duplicate-candidate", { date: original.date, title: original.title });
    await commitLedgerImport(ownerId, "hyundai-card", batch([original, candidate]));
    const options = { includeImportReview: true };
    const full = await readLedgerState(ownerId, options);
    const bounded = await readLedgerPeriodState(ownerId, getLedgerAnalyticsReadPeriod("2026-10"), options);

    expect(bounded.entries).toEqual([]);
    expect(bounded.classificationSuggestions).toEqual(full.classificationSuggestions);
    expect(bounded.classificationSuggestions).toEqual(expect.arrayContaining([
      expect.objectContaining({ merchantName: "오래된 상점", sampleCount: 2, paymentMethod: "bank-account" }),
    ]));
    expect(bounded.duplicateCandidates).toEqual(full.duplicateCandidates);
    expect(bounded.duplicateCandidates[0]).toMatchObject({
      existingEntry: { id: original.id, title: original.title },
      candidateEntry: { id: candidate.id, title: candidate.title },
    });

    await updateLedgerEntriesBulk(ownerId, ["old-classification-1", "old-classification-2"], { category: "개인 식비/카페" });
    const withHistory = await readLedgerState(ownerId, options);
    const measured = await captureQueries(() => readLedgerPeriodState(ownerId, getLedgerAnalyticsReadPeriod("2026-10"), options));
    expect(measured.result.classificationSuggestions).toEqual(withHistory.classificationSuggestions);
    // One period read and one duplicate-summary lookup; complete manual history
    // already carries the merchant names needed for suggestions.
    expect(measured.queries.filter((query) => query.includes('from "ledger_entries"'))).toHaveLength(2);
  });
});

describe("batched ledger writes", () => {
  it("updates 500 categories with one history insert, zero card reads and preserved links and ownership", async () => {
    const cardId = randomUUID();
    await getDb().insert(creditCards).values({ id: cardId, userId: ownerId, name: "연결 유지", statementClosingDay: 14, paymentDay: 25 });
    const rows = Array.from({ length: 500 }, (_, index) => entry(`bulk-${index}`, { aggregationStatus: index % 2 ? null : "included" }));
    rows[0] = entry("bulk-0", { creditCardId: cardId, paymentMethod: "credit-card", recurringEntryId: "scheduled", recurringOccurrenceDate: "2026-09-21", recurringDecision: "matched" });
    await insertEntries(ownerId, [
      entry("scheduled", { date: "2020-01-21", repeat: "monthly", occurrenceDay: 21, paymentMethod: "credit-card", creditCardId: cardId }),
      ...rows,
    ]);
    await insertEntries(strangerId, [entry("foreign")]);
    const measured = await captureQueries(() => updateLedgerEntriesBulk(ownerId, rows.map((row) => row.id), { category: "개인 생활비", aggregationStatus: "included" }));

    expect(measured.result).toHaveLength(500);
    expect(measured.queries).toHaveLength(6);
    expect(measured.queries.filter((query) => query.includes('from "credit_cards"'))).toHaveLength(0);
    expect(measured.queries.filter((query) => query.startsWith('insert into "ledger_classification_history"'))).toHaveLength(1);
    const history = await getDb().select().from(ledgerClassificationHistory).where(eq(ledgerClassificationHistory.userId, ownerId));
    expect(history).toHaveLength(500);
    expect(history.every((row) => row.reason === "manual" && row.beforeValue.category === "기타" && row.afterValue.category === "개인 생활비")).toBe(true);
    const [linked] = await getDb().select().from(ledgerEntries).where(and(eq(ledgerEntries.userId, ownerId), eq(ledgerEntries.id, "bulk-0")));
    expect(linked).toMatchObject({ creditCardId: cardId, recurringEntryId: "scheduled", recurringOccurrenceDate: "2026-09-21", recurringDecision: "matched" });

    const repeated = await captureQueries(() => updateLedgerEntriesBulk(ownerId, rows.map((row) => row.id), { category: "개인 생활비" }));
    expect(repeated.queries.filter((query) => query.startsWith("insert"))).toHaveLength(0);
    await expect(updateLedgerEntriesBulk(ownerId, ["bulk-0", "foreign"], { category: "대출" }))
      .rejects.toMatchObject({ status: 404, code: "ENTRY_NOT_FOUND" });
    const [unchanged] = await getDb().select().from(ledgerEntries).where(and(eq(ledgerEntries.userId, ownerId), eq(ledgerEntries.id, "bulk-0")));
    expect(unchanged.category).toBe("개인 생활비");
  });

  it("invalidates cash-plan links in one batch without touching another owner's links", async () => {
    const rows = Array.from({ length: 20 }, (_, index) => entry(`linked-${index}`, { aggregationStatus: "included" }));
    await insertEntries(ownerId, rows);
    await insertEntries(strangerId, [rows[0]]);
    await getDb().insert(availableItems).values([
      ...rows.map((row) => ({ id: row.id, userId: ownerId, name: row.title, amount: row.amount, kind: row.kind, status: "linked" as const, linkedEntryId: row.id })),
      { id: rows[0].id, userId: strangerId, name: "다른 계정", amount: 1000, kind: "expense", status: "linked" as const, linkedEntryId: rows[0].id },
    ]);
    const measured = await captureQueries(() => updateLedgerEntriesBulk(ownerId, rows.map((row) => row.id), { aggregationStatus: "excluded" }));
    expect(measured.queries.filter((query) => query.includes('from "available_items"'))).toHaveLength(1);
    expect(measured.queries.filter((query) => query.startsWith('update "available_items"'))).toHaveLength(1);
    const restored = await getDb().select().from(availableItems).where(eq(availableItems.userId, ownerId));
    expect(restored).toHaveLength(rows.length);
    expect(restored.every((item) => item.status === "planned" && item.linkedEntryId === null)).toBe(true);
    const [foreign] = await getDb().select().from(availableItems).where(eq(availableItems.userId, strangerId));
    expect(foreign).toMatchObject({ status: "linked", linkedEntryId: rows[0].id });
  });

  it("inserts large imports in bounded batches and skips a repeated file without entry writes", async () => {
    const entries = Array.from({ length: 1_100 }, (_, index) => importedEntry(`import-${index}`, { amount: index + 1 }));
    const first = await captureQueries(() => commitLedgerImport(ownerId, "hyundai-card", batch(entries)));
    expect(first.result).toMatchObject({ importedCount: 1_100, skippedCount: 0, suspectedDuplicateCount: 0 });
    expect(first.queries.filter((query) => query.startsWith('insert into "ledger_entries"'))).toHaveLength(3);
    expect(first.queries).toHaveLength(12);
    const repeated = await captureQueries(() => commitLedgerImport(ownerId, "hyundai-card", batch(entries)));
    expect(repeated.result).toMatchObject({ importedCount: 0, skippedCount: 1_100 });
    expect(repeated.queries.filter((query) => query.startsWith('insert into "ledger_entries"'))).toHaveLength(0);
    expect(repeated.queries).toHaveLength(9);
  });

  it("bases in-batch candidates on successful inserts and retries exact identities after an ID conflict", async () => {
    await insertEntries(ownerId, [entry("occupied-id", { title: "기존 수동 거래" })]);
    const conflict = importedEntry("occupied-id", { title: "동일 금액 가맹점" });
    const survivor = { ...conflict, id: "surviving-identity" };
    const suspected = importedEntry("suspected", { title: conflict.title });
    const duplicate = { ...survivor, id: "exact-duplicate" };
    const result = await commitLedgerImport(ownerId, "hyundai-card", batch([conflict, survivor, suspected, duplicate]));

    expect(result).toMatchObject({ importedCount: 2, skippedCount: 2, suspectedDuplicateCount: 1 });
    const state = await readLedgerState(ownerId, { includeImportReview: true });
    expect(state.entries.find((row) => row.id === survivor.id)?.aggregationStatus).toBe("included");
    expect(state.entries.find((row) => row.id === suspected.id)?.aggregationStatus).toBe("review");
    expect(state.duplicateCandidates).toEqual([
      expect.objectContaining({ existingEntryId: survivor.id, candidateEntryId: suspected.id, candidateAggregationStatus: "included" }),
    ]);
  });

  it("preserves duplicate groups across insert batches and concurrent imports", async () => {
    const entries = Array.from({ length: 501 }, (_, index) => importedEntry(`parallel-${index}`, { amount: index + 1 }));
    entries[500] = importedEntry("parallel-500", { title: entries[499].title, amount: entries[499].amount });
    const results = await Promise.all([
      commitLedgerImport(ownerId, "hyundai-card", batch(entries)),
      commitLedgerImport(ownerId, "hyundai-card", batch(entries)),
    ]);
    expect(results.map((result) => result.importedCount).sort((left, right) => left - right)).toEqual([0, 501]);
    expect(results.reduce((sum, result) => sum + result.suspectedDuplicateCount!, 0)).toBe(1);
    const candidates = await getDb().select().from(ledgerDuplicateCandidates).where(eq(ledgerDuplicateCandidates.userId, ownerId));
    expect(candidates).toEqual([expect.objectContaining({ existingEntryId: entries[499].id, candidateEntryId: entries[500].id })]);
  });
});

function entry(id: string, patch: Partial<LedgerEntry> = {}): LedgerEntry {
  return {
    id, title: id, amount: 10_000, date: "2026-09-21", kind: "expense", cadence: "variable",
    category: "기타", repeat: "none", account: "계좌", paymentMethod: "bank-account", settled: true,
    aggregationStatus: "included", source: "manual", classificationSource: "manual", ...patch,
  };
}

function importedEntry(id: string, patch: Partial<LedgerEntry> = {}): LedgerEntry {
  const row = entry(id, { source: "hyundai-card", account: "현대카드", paymentMethod: "credit-card", classificationSource: "parser", ...patch });
  const identity = buildLedgerImportIdentity({ source: "hyundai-card", account: row.account, date: row.date, title: row.title, amount: row.amount, kind: row.kind, nativeId: id, summary: "일시불" });
  return { ...row, ...identity, sourceKey: `hyundai-card:${id}` };
}

function batch(entries: LedgerEntry[]): LedgerImportBatch {
  return { entries, reconciliations: [], fileName: "performance.html", statementName: "성능 회귀" };
}

async function insertEntries(userId: string, entries: LedgerEntry[]) {
  await getDb().insert(ledgerEntries).values(entries.map((row) => ({
    ...row,
    userId,
    classificationSource: row.classificationSource ?? "manual",
    syncedAt: row.syncedAt ? new Date(row.syncedAt) : null,
    installment: row.installment as Record<string, unknown> | null | undefined,
    loan: row.loan as Record<string, unknown> | null | undefined,
  })));
}

async function captureQueries<T>(run: () => Promise<T>) {
  const spy = vi.spyOn(Client.prototype, "query");
  try {
    const result = await run();
    const calls: readonly (readonly unknown[])[] = spy.mock.calls;
    const queries = calls.map(([query]) => typeof query === "string" ? query :
      query && typeof query === "object" && "text" in query ? String(query.text) : "");
    const queryResults: unknown[] = await Promise.all(spy.mock.results.map((call) => call.type === "return" ? call.value : undefined));
    const queryRowCounts = queryResults.map((value) => value && typeof value === "object" && "rows" in value && Array.isArray(value.rows) ? value.rows.length : 0);
    return { result, queries, queryRowCounts };
  } finally {
    spy.mockRestore();
  }
}
