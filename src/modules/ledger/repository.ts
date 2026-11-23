import "server-only";

import { createHash } from "node:crypto";
import type { z } from "zod";

import { and, asc, desc, eq, gte, ilike, inArray, isNotNull, isNull, lte, ne, or, sql } from "drizzle-orm";

import { getDb } from "@/db/client";
import {
  availableItems,
  cardSyncs,
  creditCards,
  ledgerClassificationHistory,
  ledgerDuplicateCandidates,
  ledgerEntries,
  ledgerImportTombstones,
  ledgerSettings,
} from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";
import {
  CASHFLOW_EXCLUSION_LIMIT,
  applyCashflowExclusionChange,
  normalizeCashflowExclusions,
} from "@/modules/ledger/cashflow";
import { CREDIT_CARD_CATALOG } from "@/modules/ledger/credit-card-catalog";
import { normalizeLoanEntryInput } from "@/modules/ledger/entry-consistency";
import { loanPrepaymentSchema, prepareLoanPrepayment, type LoanPrepaymentInput } from "@/modules/ledger/loan-prepayments";
import {
  CATEGORIES,
  DEFAULT_BUDGETS,
  applyOrderedClassificationRulesToEntry,
  applyOrderedMerchantAliasesToEntry,
  buildClassificationSuggestions,
  buildClassificationSuggestionsFromSamples,
  getEntryAggregationStatus,
  getEntryPaymentMethod,
  getRawOccurrences,
  getRawOccurrenceByIdentity,
  getRecurringOccurrenceDate,
  getLedgerReconciliation,
  normalizeAggregationStatus,
  normalizeClassificationRules,
  normalizeMerchantAliases,
  normalizeMerchantKey,
  normalizePaymentMethod,
  type Category,
  type CardSyncRecord,
  type ClassificationHistorySample,
  type ClassificationRule,
  type CreditCard,
  type EntryAggregationStatus,
  type EntryCadence,
  type EntryClassificationSource,
  type EntryKind,
  type EntryPaymentMethod,
  type EntryRepeat,
  type EntrySource,
  type LedgerDuplicateCandidate,
  type LedgerEntry,
  type LedgerImportTombstone,
  type MerchantAlias,
  type MonthlyLedgerBudget,
} from "@/modules/ledger/domain";
import { canLinkRecurringOccurrence } from "@/modules/ledger/recurring-reconciliation";
import { expandLedgerReadPeriod, type LedgerReadPeriod } from "@/modules/ledger/read-period";
import { creditCardImportLinkSchema, monthlyLedgerBudgetSchema, ledgerRecurringChangeSchema, availableItemSchema, availableItemResolutionSchema, ledgerSearchSchema } from "@/modules/ledger/schemas";
import {
  buildLedgerIdentityFromEntry,
  LEDGER_IMPORT_PARSER_VERSION,
} from "@/modules/ledger/import-identity";
import type {
  LedgerImportBatch,
  LedgerImportReconciliation,
  LedgerImportSource,
} from "@/modules/ledger/imports";

const CASHFLOW_EXCLUSIONS_SETTING_KEY = "cashflowExclusions";

type ReadLedgerStateOptions = {
  includeImportReview?: boolean;
  includeClassificationSuggestions?: boolean;
  entryPeriod?: LedgerReadPeriod;
};

type LedgerRepositoryTransaction = Parameters<
  Parameters<ReturnType<typeof getDb>["transaction"]>[0]
>[0];
type LedgerReadDatabase = ReturnType<typeof getDb> | LedgerRepositoryTransaction;

export async function readLedgerState(
  userId: string,
  options: ReadLedgerStateOptions = {},
  db: LedgerReadDatabase = getDb(),
  serializeReads = false,
) {
  const includeClassificationSuggestions = options.includeClassificationSuggestions ?? true;
  const entryPeriod = options.entryPeriod && expandLedgerReadPeriod(options.entryPeriod);
  const entryRowsPromise = db
    .select()
    .from(ledgerEntries)
    .where(and(
      eq(ledgerEntries.userId, userId),
      entryPeriod ? or(
        and(gte(ledgerEntries.date, entryPeriod.startDate), lte(ledgerEntries.date, entryPeriod.endDate)),
        // Schedules can start years earlier. Keep their source records for expansion,
        // linked actuals and the dashboard's loan progress independently of date.
        ne(ledgerEntries.repeat, "none"),
        isNotNull(ledgerEntries.installment),
        isNotNull(ledgerEntries.loan),
      ) : undefined,
    ))
    .orderBy(desc(ledgerEntries.date), asc(ledgerEntries.id));
  const settingRowsPromise = db
    .select()
    .from(ledgerSettings)
    .where(eq(ledgerSettings.userId, userId));
  const creditCardRowsPromise = db
    .select()
    .from(creditCards)
    .where(eq(creditCards.userId, userId))
    .orderBy(asc(creditCards.name), asc(creditCards.id));
  const syncRowsPromise = db
    .select()
    .from(cardSyncs)
    .where(eq(cardSyncs.userId, userId))
    .orderBy(desc(cardSyncs.syncedAt));
  const candidateRowsPromise = options.includeImportReview
    ? db
        .select()
        .from(ledgerDuplicateCandidates)
        .where(
          and(
            eq(ledgerDuplicateCandidates.userId, userId),
            eq(ledgerDuplicateCandidates.status, "pending"),
          ),
        )
        .orderBy(desc(ledgerDuplicateCandidates.createdAt))
        .limit(100)
    : Promise.resolve([]);
  const tombstoneRowsPromise = options.includeImportReview
    ? db
        .select()
        .from(ledgerImportTombstones)
        .where(eq(ledgerImportTombstones.userId, userId))
        .orderBy(desc(ledgerImportTombstones.createdAt))
        .limit(50)
    : Promise.resolve([]);
  const historyRowsPromise = includeClassificationSuggestions
    ? db
        .select()
        .from(ledgerClassificationHistory)
        .where(
          and(
            eq(ledgerClassificationHistory.userId, userId),
            eq(ledgerClassificationHistory.reason, "manual"),
          ),
        )
        .orderBy(desc(ledgerClassificationHistory.createdAt))
        .limit(1_000)
    : Promise.resolve([]);
  const [entryRows, settingRows, creditCardRows, syncRows, candidateRows, tombstoneRows, historyRows] =
    serializeReads
      ? [
          await entryRowsPromise,
          await settingRowsPromise,
          await creditCardRowsPromise,
          await syncRowsPromise,
          await candidateRowsPromise,
          await tombstoneRowsPromise,
          await historyRowsPromise,
        ]
      : await Promise.all([
          entryRowsPromise,
          settingRowsPromise,
          creditCardRowsPromise,
          syncRowsPromise,
          candidateRowsPromise,
          tombstoneRowsPromise,
          historyRowsPromise,
        ]);
  const settings = Object.fromEntries(settingRows.map((row) => [row.key, row.value]));
  const entries = entryRows.map(toDomainEntry);
  const entriesById = new Map<string, DuplicateEntrySummary>(entries.map((entry) => [entry.id, entry]));
  if (entryPeriod && candidateRows.length > 0) {
    const missingIds = [...new Set(candidateRows.flatMap((candidate) => [candidate.existingEntryId, candidate.candidateEntryId]))]
      .filter((id) => !entriesById.has(id));
    if (missingIds.length > 0) {
      const relatedRows = await db.select({
        id: ledgerEntries.id, title: ledgerEntries.title, amount: ledgerEntries.amount,
        date: ledgerEntries.date, source: ledgerEntries.source,
      }).from(ledgerEntries).where(and(eq(ledgerEntries.userId, userId), inArray(ledgerEntries.id, missingIds)));
      for (const row of relatedRows) entriesById.set(row.id, { ...row, source: row.source as EntrySource | null });
    }
  }
  const classificationSuggestions = !includeClassificationSuggestions ? [] : entryPeriod
    ? await readPeriodClassificationSuggestions(db, userId, historyRows)
    : buildClassificationSuggestions(entries, toClassificationHistorySamples(historyRows, entries));

  return {
    entries,
    creditCards: creditCardRows.map(toDomainCreditCard),
    cashReserve: typeof settings.cashReserve === "number" ? settings.cashReserve : 0,
    cashflowExclusions: normalizeCashflowExclusions(settings[CASHFLOW_EXCLUSIONS_SETTING_KEY]),
    budgets: { ...DEFAULT_BUDGETS, ...objectValue(settings.budgets) } as Record<Category, number>,
    monthlyBudgets: Object.fromEntries(settingRows.flatMap((row) => {
      if (!/^budget:\d{4}-(0[1-9]|1[0-2])$/.test(row.key)) return [];
      const parsed = monthlyLedgerBudgetSchema.safeParse(row.value);
      return parsed.success ? [[row.key.slice(7), parsed.data as MonthlyLedgerBudget]] : [];
    })),
    budgetExcludedCategories: Array.isArray(settings.budgetExcludedCategories)
      ? (settings.budgetExcludedCategories as Category[])
      : [],
    classificationRules: normalizeClassificationRules(settings.classificationRules),
    merchantAliases: normalizeMerchantAliases(settings.merchantAliases),
    cardSyncs: syncRows.map((row) => ({
      ...row,
      source: row.source as CardSyncRecord["source"],
    })),
    duplicateCandidates: candidateRows.map((row) =>
      toDomainDuplicateCandidate(row, entriesById),
    ),
    importTombstones: tombstoneRows.map((row) => ({
      ...row,
      source: row.source as LedgerImportTombstone["source"],
      reason: row.reason as LedgerImportTombstone["reason"],
      reconciliationStatus:
        row.reconciliationStatus as LedgerImportTombstone["reconciliationStatus"],
    })),
    classificationSuggestions,
  };
}

/** Bounded transaction history for period consumers; exports retain readLedgerState. */
export function readLedgerPeriodState(
  userId: string,
  period: LedgerReadPeriod,
  options: Omit<ReadLedgerStateOptions, "entryPeriod"> = {},
  db: LedgerReadDatabase = getDb(),
  serializeReads = false,
) {
  return readLedgerState(userId, { ...options, entryPeriod: period }, db, serializeReads);
}

export async function createLedgerEntry(userId: string, input: LedgerEntry) {
  input = normalizeLoanEntryInput(input);
  const identity = buildLedgerIdentityFromEntry(input);
  return getDb().transaction(async (tx) => {
    await assertCreditCardAssignment(tx, userId, input.creditCardId, input.paymentMethod);
    const [entry] = await tx
      .insert(ledgerEntries)
      .values(toInsertEntry(userId, {
        ...input,
        ...(input.creditCardId ? { cardPaymentDay: null } : {}),
        merchantKey: input.merchantKey ?? identity.merchantKey,
        canonicalMerchant: input.canonicalMerchant ?? input.title,
        duplicateKey: input.duplicateKey ?? identity.duplicateKey,
        classificationSource: input.classificationSource ?? "manual",
        classificationConfidence: input.classificationConfidence ?? 100,
      }))
      .returning();
    return toDomainEntry(entry);
  });
}

export async function updateLedgerEntry(
  userId: string,
  entryId: string,
  input: Partial<LedgerEntry>,
) {
  return getDb().transaction(async (tx) => {
    await lockRecurringLinks(tx, userId);
    const [before] = await tx
      .select()
      .from(ledgerEntries)
      .where(and(eq(ledgerEntries.userId, userId), eq(ledgerEntries.id, entryId)))
      .limit(1).for("update");
    if (!before) return null;

    input = normalizeLoanEntryInput(input, toDomainEntry(before));

    const resolvedPaymentMethod = input.paymentMethod ?? before.paymentMethod;
    const resolvedCreditCardId = input.paymentMethod !== undefined && input.paymentMethod !== "credit-card"
      ? null
      : input.creditCardId === undefined
        ? before.creditCardId
        : input.creditCardId;
    await assertCreditCardAssignment(tx, userId, resolvedCreditCardId, resolvedPaymentMethod);

    const beforeEntry = toDomainEntry(before);
    const classificationEdited = hasClassificationChange(beforeEntry, input);
    const identityChanged = input.title !== undefined || input.date !== undefined ||
      input.amount !== undefined || input.kind !== undefined;
    const updatedAt = new Date();
    const recurrenceChanged = identityChanged || input.repeat !== undefined || input.occurrenceDay !== undefined ||
      input.endDate !== undefined || input.loan !== undefined || input.paymentMethod !== undefined ||
      input.creditCardId !== undefined || input.aggregationStatus !== undefined || input.settled !== undefined ||
      input.account !== undefined || input.cardPaymentDay !== undefined || input.installment !== undefined;
    const identity = identityChanged
      ? buildLedgerIdentityFromEntry({
          ...beforeEntry,
          ...input,
          ...(input.title !== undefined
            ? { canonicalMerchant: input.title, merchantKey: normalizeMerchantKey(input.title) }
            : {}),
        })
      : null;
    const patch = {
      ...toStorageEntry(input),
      ...(before.recurringEntryId && input.repeat !== undefined && input.repeat !== "none"
        ? { recurringEntryId: null, recurringOccurrenceDate: null, recurringDecision: null } : {}),
      ...(resolvedCreditCardId
        ? { creditCardId: resolvedCreditCardId, cardPaymentDay: null }
        : input.paymentMethod !== undefined && input.paymentMethod !== "credit-card"
          ? { creditCardId: null, cardPaymentDay: null }
          : resolvedCreditCardId !== before.creditCardId
            ? { creditCardId: resolvedCreditCardId }
            : {}),
      ...(input.title !== undefined
        ? {
            merchantKey: normalizeMerchantKey(input.title),
            canonicalMerchant: input.title,
          }
        : {}),
      ...(identity ? { duplicateKey: identity.duplicateKey } : {}),
      ...(classificationEdited
        ? {
            classificationSource: "manual" as const,
            classificationRuleId: null,
            classificationConfidence: 100,
          }
        : {}),
      updatedAt,
    };
    const [entry] = await tx
      .update(ledgerEntries)
      .set(patch)
      .where(and(eq(ledgerEntries.userId, userId), eq(ledgerEntries.id, entryId)))
      .returning();
    if (entry && recurrenceChanged) await clearInvalidRecurringLinks(tx, userId, toDomainEntry(entry), updatedAt);
    if (entry) await clearInvalidAvailableLinks(tx, userId, [toDomainEntry(entry)], updatedAt);
    if (entry && classificationEdited) {
      await recordClassificationChange(tx, userId, before, entry, "manual");
    }
    if (entry && identityChanged) {
      await settleStaleDuplicateCandidates(tx, userId, [entry.id], updatedAt);
    }
    if (entry && recurrenceChanged) {
      const [current] = await tx
        .select()
        .from(ledgerEntries)
        .where(and(eq(ledgerEntries.userId, userId), eq(ledgerEntries.id, entry.id)))
        .limit(1);
      return current ? toDomainEntry(current) : null;
    }
    return entry ? toDomainEntry(entry) : null;
  });
}

export async function addLoanPrepayment(
  userId: string, entryId: string, input: LoanPrepaymentInput, today: string,
) {
  return mutateLoanPrepayments(userId, entryId, (entry) => {
    const payment = loanPrepaymentSchema.parse(input);
    const history = entry.loan!.prepayments ?? [];
    const existing = history.find((event) => event.id === payment.id);
    if (existing) {
      if (existing.date !== payment.date || existing.principalAmount !== payment.principalAmount ||
        existing.interestAmount !== payment.interestAmount || existing.feeAmount !== payment.feeAmount ||
        existing.repaymentMethod !== payment.repaymentMethod || existing.recordExpense !== payment.recordExpense) {
        throw new PublicHttpError(409, "PREPAYMENT_ID_CONFLICT", "같은 중도상환 ID에 다른 내용이 저장되어 있습니다.");
      }
      return null;
    }
    const event = prepareLoanPrepayment(entry, payment, today);
    return { ...entry.loan!, prepayments: [...history, event].sort((left, right) => left.date.localeCompare(right.date)) };
  });
}

export async function deleteLoanPrepayment(userId: string, entryId: string, id: string) {
  return mutateLoanPrepayments(userId, entryId, (entry) => {
    const history = entry.loan!.prepayments ?? [];
    const index = history.findIndex((event) => event.id === id);
    if (index === -1) return null;
    if (index !== history.length - 1) {
      throw new PublicHttpError(409, "PREPAYMENT_NOT_LATEST", "가장 최근 중도상환부터 취소해주세요.");
    }
    return { ...entry.loan!, prepayments: history.slice(0, -1) };
  });
}

async function mutateLoanPrepayments(
  userId: string, entryId: string,
  mutate: (entry: LedgerEntry) => NonNullable<LedgerEntry["loan"]> | null,
) {
  return getDb().transaction(async (tx) => {
    await lockRecurringLinks(tx, userId);
    const [row] = await tx.select().from(ledgerEntries)
      .where(and(eq(ledgerEntries.userId, userId), eq(ledgerEntries.id, entryId))).limit(1).for("update");
    if (!row) throw new PublicHttpError(404, "ENTRY_NOT_FOUND", "원장 항목을 찾을 수 없습니다.");
    const before = toDomainEntry(row);
    if (!before.loan) throw new PublicHttpError(400, "NOT_A_LOAN", "대출 항목에서만 중도상환을 기록할 수 있습니다.");
    const loan = mutate(before);
    if (!loan) return before;
    const updatedAt = new Date();
    const [updated] = await tx.update(ledgerEntries).set({ loan, updatedAt })
      .where(and(eq(ledgerEntries.userId, userId), eq(ledgerEntries.id, entryId))).returning();
    await clearInvalidRecurringLinks(tx, userId, toDomainEntry(updated), updatedAt);
    const [current] = await tx.select().from(ledgerEntries)
      .where(and(eq(ledgerEntries.userId, userId), eq(ledgerEntries.id, entryId))).limit(1);
    return toDomainEntry(current);
  });
}

export async function deleteLedgerEntry(userId: string, entryId: string) {
  return getDb().transaction(async (tx) => {
    await lockRecurringLinks(tx, userId);
    const [entry] = await tx
      .select()
      .from(ledgerEntries)
      .where(and(eq(ledgerEntries.userId, userId), eq(ledgerEntries.id, entryId)))
      .limit(1).for("update");
    if (!entry) return null;

    if (isImportedSource(entry.source)) {
      await insertTombstone(tx, userId, toDomainEntry(entry), "deleted");
    }
    await settleDuplicateCandidatesForRemovedEntries(tx, userId, [entryId], new Date());
    await tx
      .delete(ledgerEntries)
      .where(and(eq(ledgerEntries.userId, userId), eq(ledgerEntries.id, entryId)));
    return { id: entry.id };
  });
}

export async function updateLedgerEntriesBulk(
  userId: string,
  entryIds: string[],
  patch: Pick<Partial<LedgerEntry>, "category" | "aggregationStatus" | "paymentMethod" | "creditCardId">,
) {
  const uniqueIds = [...new Set(entryIds)];
  return getDb().transaction(async (tx) => {
    await lockRecurringLinks(tx, userId);
    if (patch.creditCardId !== undefined && patch.paymentMethod !== "credit-card") {
      throw new PublicHttpError(400, "INVALID_CREDIT_CARD_ASSIGNMENT", "카드를 연결하거나 해제하려면 신용카드 결제수단을 선택해주세요.");
    }
    await assertCreditCardAssignment(tx, userId, patch.creditCardId, patch.paymentMethod);
    const beforeRows = await tx
      .select()
      .from(ledgerEntries)
      .where(and(eq(ledgerEntries.userId, userId), inArray(ledgerEntries.id, uniqueIds))).for("update");
    if (beforeRows.length !== uniqueIds.length) {
      throw new PublicHttpError(404, "ENTRY_NOT_FOUND", "선택한 원장 항목을 찾을 수 없습니다.");
    }
    const updatedAt = new Date();
    const updated = await tx
      .update(ledgerEntries)
      .set({
        ...toStorageEntry(patch),
        ...(patch.creditCardId !== undefined
          ? { creditCardId: patch.creditCardId, cardPaymentDay: null }
          : patch.paymentMethod !== undefined && patch.paymentMethod !== "credit-card"
          ? { creditCardId: null, cardPaymentDay: null }
          : {}),
        classificationSource: "manual",
        classificationRuleId: null,
        classificationConfidence: 100,
        updatedAt,
      })
      .where(and(eq(ledgerEntries.userId, userId), inArray(ledgerEntries.id, uniqueIds)))
      .returning();
    const beforeById = new Map(beforeRows.map((entry) => [entry.id, entry]));
    const classificationChanges: Array<typeof ledgerClassificationHistory.$inferInsert> = [];
    const availableLinkChanges: LedgerEntry[] = [];
    for (const entry of updated) {
      const before = beforeById.get(entry.id);
      if (!before) continue;
      const domainEntry = toDomainEntry(entry);
      if (getEntryAggregationStatus(toDomainEntry(before)) !== getEntryAggregationStatus(domainEntry)) {
        availableLinkChanges.push(domainEntry);
      }
      // Category edits (including unchanged aggregation/payment fields sent by the
      // UI) cannot invalidate a financial link. Preserve its identity untouched.
      if (getEntryAggregationStatus(toDomainEntry(before)) !== getEntryAggregationStatus(toDomainEntry(entry)) ||
        before.paymentMethod !== entry.paymentMethod || before.creditCardId !== entry.creditCardId ||
        before.cardPaymentDay !== entry.cardPaymentDay) {
        await clearInvalidRecurringLinks(tx, userId, toDomainEntry(entry), updatedAt);
      }
      const change = classificationChangeValues(userId, before, entry, "manual");
      if (change) classificationChanges.push(change);
    }
    await clearInvalidAvailableLinks(tx, userId, availableLinkChanges, updatedAt);
    for (let offset = 0; offset < classificationChanges.length; offset += 500) {
      await tx.insert(ledgerClassificationHistory).values(classificationChanges.slice(offset, offset + 500));
    }
    return updated.map((entry) => entry.id);
  });
}

export async function saveLedgerSettings(
  userId: string,
  input: {
    cashReserve?: number;
    budgetMonth?: string;
    budgets: Record<Category, number>;
    budgetExcludedCategories: Category[];
    classificationRules: ClassificationRule[];
    merchantAliases: MerchantAlias[];
  },
) {
  await getDb().transaction(async (tx) => {
    const { budgetMonth, budgets, budgetExcludedCategories, ...settings } = input;
    const values = {
      ...settings,
      ...(budgetMonth
        ? { [`budget:${budgetMonth}`]: { budgets, excludedCategories: budgetExcludedCategories } }
        : { budgets, budgetExcludedCategories }),
    };
    for (const [key, value] of Object.entries(values)) {
      await tx
        .insert(ledgerSettings)
        .values({ userId, key, value })
        .onConflictDoUpdate({
          target: [ledgerSettings.userId, ledgerSettings.key],
          set: { value, updatedAt: new Date() },
        });
    }
  });
  return readLedgerState(userId, { includeImportReview: true });
}

export async function saveLedgerCashReserve(userId: string, cashReserve: number) {
  await getDb()
    .insert(ledgerSettings)
    .values({ userId, key: "cashReserve", value: cashReserve })
    .onConflictDoUpdate({
      target: [ledgerSettings.userId, ledgerSettings.key],
      set: { value: cashReserve, updatedAt: new Date() },
    });
  return cashReserve;
}

/**
 * Applies a delta instead of replacing the list, so two tabs excluding different rows both
 * keep their change. `null` clears every saved exclusion.
 */
export async function updateCashflowExclusions(
  userId: string,
  change: { add: readonly string[]; remove: readonly string[] } | null,
  today: string,
) {
  return getDb().transaction(async (tx) => {
    // The settings row may not exist yet, so a row lock cannot serialize the first writers.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`ledger-cashflow-exclusions:${userId}`}, 0))`);
    const [row] = await tx
      .select({ value: ledgerSettings.value })
      .from(ledgerSettings)
      .where(and(eq(ledgerSettings.userId, userId), eq(ledgerSettings.key, CASHFLOW_EXCLUSIONS_SETTING_KEY)));
    const exclusions = change
      ? applyCashflowExclusionChange(normalizeCashflowExclusions(row?.value), change, today)
      : [];
    if (exclusions.length > CASHFLOW_EXCLUSION_LIMIT) {
      throw new PublicHttpError(
        422,
        "CASHFLOW_EXCLUSION_LIMIT",
        `계산에서 제외할 수 있는 항목은 최대 ${CASHFLOW_EXCLUSION_LIMIT.toLocaleString("ko-KR")}건입니다. 제외를 초기화한 뒤 다시 선택해주세요.`,
      );
    }
    await tx
      .insert(ledgerSettings)
      .values({ userId, key: CASHFLOW_EXCLUSIONS_SETTING_KEY, value: exclusions })
      .onConflictDoUpdate({
        target: [ledgerSettings.userId, ledgerSettings.key],
        set: { value: exclusions, updatedAt: new Date() },
      });
    return exclusions;
  });
}

export async function findExistingLedgerSourceKeys(userId: string, sourceKeys: string[]) {
  const uniqueKeys = [...new Set(sourceKeys.filter(Boolean))];
  const existing = new Set<string>();

  for (let offset = 0; offset < uniqueKeys.length; offset += 1_000) {
    const chunk = uniqueKeys.slice(offset, offset + 1_000);
    if (chunk.length === 0) continue;
    const rows = await getDb()
      .select({ sourceKey: ledgerEntries.sourceKey })
      .from(ledgerEntries)
      .where(and(eq(ledgerEntries.userId, userId), inArray(ledgerEntries.sourceKey, chunk)));
    for (const row of rows) {
      if (row.sourceKey) existing.add(row.sourceKey);
    }
  }

  return existing;
}

export async function previewLedgerImport(
  userId: string,
  source: LedgerImportSource,
  batch: LedgerImportBatch,
) {
  const db = getDb();
  const [entryRows, settingRows, tombstoneRows, creditCardRows] = await Promise.all([
    db
      .select({
        id: ledgerEntries.id,
        sourceKey: ledgerEntries.sourceKey,
        fingerprint: ledgerEntries.fingerprint,
        duplicateKey: ledgerEntries.duplicateKey,
        repeat: ledgerEntries.repeat,
      })
      .from(ledgerEntries)
      .where(eq(ledgerEntries.userId, userId)),
    db.select().from(ledgerSettings).where(eq(ledgerSettings.userId, userId)),
    db
      .select({
        source: ledgerImportTombstones.source,
        sourceKey: ledgerImportTombstones.sourceKey,
        fingerprint: ledgerImportTombstones.fingerprint,
        reason: ledgerImportTombstones.reason,
        reconciliationStatus: ledgerImportTombstones.reconciliationStatus,
      })
      .from(ledgerImportTombstones)
      .where(eq(ledgerImportTombstones.userId, userId)),
    db.select({ id: creditCards.id, name: creditCards.name, importAccounts: creditCards.importAccounts })
      .from(creditCards).where(eq(creditCards.userId, userId)),
  ]);
  const settings = Object.fromEntries(settingRows.map((row) => [row.key, row.value]));
  const rules = normalizeClassificationRules(settings.classificationRules);
  const aliases = normalizeMerchantAliases(settings.merchantAliases);
  const sourceKeys = new Set(entryRows.flatMap((entry) => entry.sourceKey ? [entry.sourceKey] : []));
  const fingerprints = new Set(entryRows.flatMap((entry) => entry.fingerprint ? [entry.fingerprint] : []));
  const duplicateKeys = new Set(entryRows.flatMap((entry) => entry.repeat === "none" && entry.duplicateKey ? [entry.duplicateKey] : []));
  const tombstoneSourceKeys = new Set(
    [
      ...tombstoneRows.flatMap((item) => item.source === source && item.sourceKey ? [item.sourceKey] : []),
      ...batch.reconciliations.map((item) => item.sourceKey),
    ],
  );
  const tombstoneFingerprints = new Set(
    [
      ...tombstoneRows.flatMap((item) => item.source === source && item.fingerprint ? [item.fingerprint] : []),
      ...batch.reconciliations.map((item) => item.fingerprint),
    ],
  );
  const batchSourceKeys = new Set(
    batch.entries.flatMap((entry) => entry.sourceKey ? [entry.sourceKey] : []),
  );
  const batchFingerprints = new Set(
    batch.entries.flatMap((entry) => entry.fingerprint ? [entry.fingerprint] : []),
  );
  const matchedTombstoneSourceKeys = new Set(
    tombstoneRows.flatMap((item) =>
      item.source === source &&
      item.reconciliationStatus === "matched" &&
      item.sourceKey
        ? [item.sourceKey]
        : []),
  );
  const matchedTombstoneFingerprints = new Set(
    tombstoneRows.flatMap((item) =>
      item.source === source &&
      item.reconciliationStatus === "matched" &&
      item.fingerprint
        ? [item.fingerprint]
        : []),
  );

  const entries = batch.entries.map((entry) => {
    const classified = prepareImportedEntry(entry, source, batch.fileName, null, rules, aliases, creditCardRows);
    const sourceKey = classified.sourceKey ?? classified.id;
    const fingerprint = classified.fingerprint ?? "";
    const duplicateKey = classified.duplicateKey ?? "";
    const ignored = tombstoneSourceKeys.has(sourceKey) || Boolean(fingerprint && tombstoneFingerprints.has(fingerprint));
    const duplicate = sourceKeys.has(sourceKey) || Boolean(fingerprint && fingerprints.has(fingerprint));
    const suspectedDuplicate = !ignored && !duplicate && Boolean(duplicateKey && duplicateKeys.has(duplicateKey));

    sourceKeys.add(sourceKey);
    if (fingerprint) fingerprints.add(fingerprint);
    if (duplicateKey) duplicateKeys.add(duplicateKey);
    return { ...classified, duplicate, suspectedDuplicate, ignored };
  });
  let reconciledCount = 0;
  let pendingReconciliationCount = 0;
  const seenReconciliations = new Set<string>();
  for (const reconciliation of batch.reconciliations) {
    const key = `${reconciliation.sourceKey}|${reconciliation.fingerprint}`;
    if (seenReconciliations.has(key)) continue;
    seenReconciliations.add(key);
    const matched =
      sourceKeys.has(reconciliation.sourceKey) ||
      fingerprints.has(reconciliation.fingerprint) ||
      batchSourceKeys.has(reconciliation.sourceKey) ||
      batchFingerprints.has(reconciliation.fingerprint) ||
      matchedTombstoneSourceKeys.has(reconciliation.sourceKey) ||
      matchedTombstoneFingerprints.has(reconciliation.fingerprint);
    if (matched) reconciledCount += 1;
    else pendingReconciliationCount += 1;
  }

  return { entries, reconciledCount, pendingReconciliationCount };
}

export async function commitLedgerImport(
  userId: string,
  source: Exclude<EntrySource, "manual">,
  input: LedgerImportBatch,
) {
  return getDb().transaction(async (tx) => {
    await lockRecurringLinks(tx, userId);
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`ledger-import:${userId}:${source}`}, 0))`,
    );
    // A transaction owns one pg client; issue its reads serially.
    const settingRows = await tx.select().from(ledgerSettings).where(eq(ledgerSettings.userId, userId));
    const tombstoneRows = await tx.select().from(ledgerImportTombstones).where(eq(ledgerImportTombstones.userId, userId));
    const creditCardRows = await tx
      .select({ id: creditCards.id, name: creditCards.name, importAccounts: creditCards.importAccounts })
      .from(creditCards)
      .where(eq(creditCards.userId, userId));
    const settings = Object.fromEntries(settingRows.map((row) => [row.key, row.value]));
    const rules = normalizeClassificationRules(settings.classificationRules);
    const aliases = normalizeMerchantAliases(settings.merchantAliases);
    const syncedAt = new Date();
    let importedCount = 0;
    let skippedCount = 0;
    let suspectedDuplicateCount = 0;
    let reconciledCount = 0;
    let pendingReconciliationCount = 0;
    let ignoredCount = 0;
    const reconciledSourceKeys = new Set<string>();
    const reconciledFingerprints = new Set<string>();
    const batchSourceKeys = new Set(
      input.entries.flatMap((entry) => entry.sourceKey ? [entry.sourceKey] : []),
    );
    const batchFingerprints = new Set(
      input.entries.flatMap((entry) => entry.fingerprint ? [entry.fingerprint] : []),
    );
    const seenReconciliations = new Set<string>();

    for (const reconciliation of input.reconciliations) {
      const reconciliationKey = `${reconciliation.sourceKey}|${reconciliation.fingerprint}`;
      if (seenReconciliations.has(reconciliationKey)) continue;
      seenReconciliations.add(reconciliationKey);
      reconciledSourceKeys.add(reconciliation.sourceKey);
      reconciledFingerprints.add(reconciliation.fingerprint);
      const matches = await tx
        .select()
        .from(ledgerEntries)
        .where(
          and(
            eq(ledgerEntries.userId, userId),
            or(
              eq(ledgerEntries.sourceKey, reconciliation.sourceKey),
              eq(ledgerEntries.fingerprint, reconciliation.fingerprint),
            ),
          ),
        );
      const sameBatchMatch =
        batchSourceKeys.has(reconciliation.sourceKey) ||
        batchFingerprints.has(reconciliation.fingerprint);
      const matched = matches.length > 0 || sameBatchMatch;
      await upsertReconciliationTombstone(
        tx,
        userId,
        source,
        reconciliation,
        matches[0]?.id ??
          input.entries.find((entry) =>
            entry.sourceKey === reconciliation.sourceKey ||
            entry.fingerprint === reconciliation.fingerprint)?.id ??
          reconciliation.sourceKey,
        matched ? "matched" : "pending",
      );
      if (matched) reconciledCount += 1;
      else pendingReconciliationCount += 1;
      if (matches.length > 0) {
        const ids = matches.map((entry) => entry.id);
        await settleDuplicateCandidatesForRemovedEntries(tx, userId, ids, syncedAt);
        await tx
          .delete(ledgerEntries)
          .where(and(eq(ledgerEntries.userId, userId), inArray(ledgerEntries.id, ids)));
      }
    }

    const currentRows = await tx
      .select({
        id: ledgerEntries.id,
        sourceKey: ledgerEntries.sourceKey,
        fingerprint: ledgerEntries.fingerprint,
        duplicateKey: ledgerEntries.duplicateKey,
        repeat: ledgerEntries.repeat,
      })
      .from(ledgerEntries)
      .where(eq(ledgerEntries.userId, userId));
    const sourceKeys = new Set(currentRows.flatMap((entry) => entry.sourceKey ? [entry.sourceKey] : []));
    const fingerprints = new Set(currentRows.flatMap((entry) => entry.fingerprint ? [entry.fingerprint] : []));
    const duplicateEntries = new Map<string, string>();
    for (const row of currentRows) {
      if (row.repeat === "none" && row.duplicateKey && !duplicateEntries.has(row.duplicateKey)) {
        duplicateEntries.set(row.duplicateKey, row.id);
      }
    }
    const tombstoneSourceKeys = new Set(
      [
        ...tombstoneRows.flatMap((item) => item.source === source && item.sourceKey ? [item.sourceKey] : []),
        ...reconciledSourceKeys,
      ],
    );
    const tombstoneFingerprints = new Set(
      [
        ...tombstoneRows.flatMap((item) => item.source === source && item.fingerprint ? [item.fingerprint] : []),
        ...reconciledFingerprints,
      ],
    );
    const pendingTombstonesBySourceKey = new Map(
      tombstoneRows.flatMap((item) =>
        item.source === source &&
        item.reconciliationStatus === "pending" &&
        item.sourceKey
          ? [[item.sourceKey, item] as const]
          : []),
    );
    const pendingTombstonesByFingerprint = new Map(
      tombstoneRows.flatMap((item) =>
        item.source === source &&
        item.reconciliationStatus === "pending" &&
        item.fingerprint
          ? [[item.fingerprint, item] as const]
          : []),
    );
    const resolvedPendingTombstones = new Set<string>();
    let pendingEntries: LedgerEntry[] = [];
    const pendingSourceKeys = new Set<string>();
    const pendingFingerprints = new Set<string>();
    const pendingIds = new Set<string>();

    async function flushPendingEntries() {
      if (pendingEntries.length === 0) return;
      const inserted = await tx.insert(ledgerEntries)
        .values(pendingEntries.map((entry) => toInsertEntry(userId, entry)))
        .onConflictDoNothing()
        .returning({ id: ledgerEntries.id });
      const insertedIds = new Set(inserted.map((entry) => entry.id));
      const candidates: Array<typeof ledgerDuplicateCandidates.$inferInsert> = [];
      const reviewIds: string[] = [];

      // Only successful inserts participate in in-batch duplicate decisions. An
      // unexpected conflict must not leave a candidate pointing at a skipped row.
      for (const entry of pendingEntries) {
        if (!insertedIds.has(entry.id)) {
          skippedCount += 1;
          continue;
        }
        importedCount += 1;
        sourceKeys.add(entry.sourceKey ?? entry.id);
        if (entry.fingerprint) fingerprints.add(entry.fingerprint);
        const duplicateKey = entry.duplicateKey ?? "";
        const existingEntryId = duplicateKey ? duplicateEntries.get(duplicateKey) : undefined;
        if (duplicateKey && !existingEntryId) duplicateEntries.set(duplicateKey, entry.id);
        if (!existingEntryId || !duplicateKey) continue;

        suspectedDuplicateCount += 1;
        reviewIds.push(entry.id);
        candidates.push({
          userId,
          existingEntryId,
          candidateEntryId: entry.id,
          duplicateKey,
          similarity: 90,
          reason: "같은 날짜·금액·가맹점",
          candidateAggregationStatus: getEntryAggregationStatus(entry),
        });
      }
      if (reviewIds.length > 0) {
        await tx.update(ledgerEntries).set({ aggregationStatus: "review" })
          .where(and(eq(ledgerEntries.userId, userId), inArray(ledgerEntries.id, reviewIds)));
        await tx.insert(ledgerDuplicateCandidates).values(candidates).onConflictDoUpdate({
          target: [
            ledgerDuplicateCandidates.userId,
            ledgerDuplicateCandidates.existingEntryId,
            ledgerDuplicateCandidates.candidateEntryId,
          ],
          set: {
            duplicateKey: sql`excluded.duplicate_key`,
            similarity: 90,
            reason: "같은 날짜·금액·가맹점",
            status: "pending",
            candidateAggregationStatus: sql`excluded.candidate_aggregation_status`,
            resolvedAt: null,
            updatedAt: syncedAt,
          },
        });
      }
      pendingEntries = [];
      pendingSourceKeys.clear();
      pendingFingerprints.clear();
      pendingIds.clear();
    }

    for (const entry of input.entries) {
      const classified = prepareImportedEntry(
        entry,
        source,
        input.fileName,
        syncedAt,
        rules,
        aliases,
        creditCardRows,
      );
      const sourceKey = classified.sourceKey ?? classified.id;
      const fingerprint = classified.fingerprint ?? "";
      if (
        tombstoneSourceKeys.has(sourceKey) ||
        Boolean(fingerprint && tombstoneFingerprints.has(fingerprint))
      ) {
        const pendingTombstone =
          pendingTombstonesBySourceKey.get(sourceKey) ??
          (fingerprint ? pendingTombstonesByFingerprint.get(fingerprint) : undefined);
        if (pendingTombstone && !resolvedPendingTombstones.has(pendingTombstone.id)) {
          await tx
            .update(ledgerImportTombstones)
            .set({ reconciliationStatus: "matched", updatedAt: syncedAt })
            .where(
              and(
                eq(ledgerImportTombstones.userId, userId),
                eq(ledgerImportTombstones.id, pendingTombstone.id),
              ),
            );
          resolvedPendingTombstones.add(pendingTombstone.id);
          reconciledCount += 1;
        }
        ignoredCount += 1;
        continue;
      }
      // Resolve exact-identity dependencies before deciding whether to skip. This
      // keeps the original sequential semantics even when an earlier insert conflicts.
      if (pendingIds.has(classified.id) || pendingSourceKeys.has(sourceKey) ||
        Boolean(fingerprint && pendingFingerprints.has(fingerprint))) {
        await flushPendingEntries();
      }
      if (sourceKeys.has(sourceKey) || Boolean(fingerprint && fingerprints.has(fingerprint))) {
        skippedCount += 1;
        continue;
      }
      pendingEntries.push(classified);
      pendingIds.add(classified.id);
      pendingSourceKeys.add(sourceKey);
      if (fingerprint) pendingFingerprints.add(fingerprint);
      // Well below PostgreSQL's parameter limit for the full entry projection.
      if (pendingEntries.length >= 500) await flushPendingEntries();
    }
    await flushPendingEntries();

    const syncRecord = {
      id: `sync-${crypto.randomUUID()}`,
      source,
      syncedAt,
      fileName: input.fileName,
      statementName: input.statementName,
      importedCount,
      skippedCount,
      suspectedDuplicateCount,
      reconciledCount,
      pendingReconciliationCount,
      ignoredCount,
      latestApprovedDate: input.latestApprovedDate,
      fileHash: input.fileHash,
      parserVersion: input.parserVersion ?? LEDGER_IMPORT_PARSER_VERSION,
    } satisfies CardSyncRecord;

    await tx.insert(cardSyncs).values({ userId, ...syncRecord });
    return syncRecord;
  });
}

export async function scanLedgerDuplicateCandidates(userId: string) {
  return getDb().transaction(async (tx) => {
    await lockRecurringLinks(tx, userId);
    const [rows, settingRows] = await Promise.all([
      tx
        .select()
        .from(ledgerEntries)
        .where(eq(ledgerEntries.userId, userId))
        .orderBy(asc(ledgerEntries.date), asc(ledgerEntries.id)),
      tx.select().from(ledgerSettings).where(eq(ledgerSettings.userId, userId)),
    ]);
    const settings = Object.fromEntries(settingRows.map((row) => [row.key, row.value]));
    const aliases = normalizeMerchantAliases(settings.merchantAliases);
    const now = new Date();

    for (const row of rows) {
      const entry = applyOrderedMerchantAliasesToEntry(toDomainEntry(row), aliases);
      const identity = buildLedgerIdentityFromEntry(entry);
      const duplicateKey = identity.duplicateKey;
      if (
        row.merchantKey !== identity.merchantKey ||
        row.canonicalMerchant !== entry.canonicalMerchant ||
        row.duplicateKey !== duplicateKey ||
        (isImportedSource(row.source) && !row.fingerprint)
      ) {
        await tx
          .update(ledgerEntries)
          .set({
            merchantKey: identity.merchantKey,
            duplicateKey,
            fingerprint: row.fingerprint ?? identity.fingerprint,
            canonicalMerchant: entry.canonicalMerchant,
          })
          .where(and(eq(ledgerEntries.userId, userId), eq(ledgerEntries.id, row.id)));
      }
    }

    await settleStaleDuplicateCandidates(tx, userId, undefined, now);
    const currentRows = await tx
      .select()
      .from(ledgerEntries)
      .where(eq(ledgerEntries.userId, userId))
      .orderBy(asc(ledgerEntries.date), asc(ledgerEntries.id));
    const groups = new Map<string, Array<typeof currentRows[number]>>();
    for (const row of currentRows) {
      if (!row.duplicateKey || row.repeat !== "none") continue;
      const group = groups.get(row.duplicateKey) ?? [];
      group.push(row);
      groups.set(row.duplicateKey, group);
    }
    // `stale` is deliberately absent: those were settled by the system because the pair
    // stopped looking like a duplicate, so they may legitimately come back. A pair the user
    // closed with "둘 다 유지" or "무시" must never be raised again — re-raising it pushed the
    // entry back to `review` and silently dropped it out of every total.
    const resolvedPairs = new Set(
      (await tx
        .select({
          existingEntryId: ledgerDuplicateCandidates.existingEntryId,
          candidateEntryId: ledgerDuplicateCandidates.candidateEntryId,
        })
        .from(ledgerDuplicateCandidates)
        .where(
          and(
            eq(ledgerDuplicateCandidates.userId, userId),
            inArray(ledgerDuplicateCandidates.status, ["pending", "kept", "ignored"]),
          ),
        ))
        .map((candidate) => `${candidate.existingEntryId}|${candidate.candidateEntryId}`),
    );

    let createdCount = 0;
    for (const [duplicateKey, group] of groups) {
      if (group.length < 2) continue;
      const [existing, ...candidates] = group;
      for (const candidate of candidates) {
        const pairKey = `${existing.id}|${candidate.id}`;
        if (resolvedPairs.has(pairKey)) continue;
        const [created] = await tx
          .insert(ledgerDuplicateCandidates)
          .values({
            userId,
            existingEntryId: existing.id,
            candidateEntryId: candidate.id,
            duplicateKey,
            similarity: 90,
            reason: "같은 날짜·금액·가맹점",
            candidateAggregationStatus: getEntryAggregationStatus(toDomainEntry(candidate)),
          })
          .onConflictDoUpdate({
            target: [
              ledgerDuplicateCandidates.userId,
              ledgerDuplicateCandidates.existingEntryId,
              ledgerDuplicateCandidates.candidateEntryId,
            ],
            set: {
              duplicateKey,
              similarity: 90,
              reason: "같은 날짜·금액·가맹점",
              status: "pending",
              candidateAggregationStatus: getEntryAggregationStatus(toDomainEntry(candidate)),
              resolvedAt: null,
              updatedAt: now,
            },
          })
          .returning({ id: ledgerDuplicateCandidates.id });
        if (created) {
          createdCount += 1;
          await tx
            .update(ledgerEntries)
            .set({ aggregationStatus: "review", updatedAt: now })
            .where(and(
              eq(ledgerEntries.userId, userId),
              eq(ledgerEntries.id, candidate.id),
            ));
          await clearInvalidRecurringLinks(tx, userId, { ...toDomainEntry(candidate), aggregationStatus: "review" }, now);
        }
      }
    }
    return { createdCount };
  });
}

export async function resolveLedgerDuplicateCandidate(
  userId: string,
  candidateId: string,
  action: "keep" | "ignore",
) {
  return getDb().transaction(async (tx) => {
    await lockRecurringLinks(tx, userId);
    const [candidate] = await tx
      .select()
      .from(ledgerDuplicateCandidates)
      .where(
        and(
          eq(ledgerDuplicateCandidates.userId, userId),
          eq(ledgerDuplicateCandidates.id, candidateId),
          eq(ledgerDuplicateCandidates.status, "pending"),
        ),
      )
      .limit(1);
    if (!candidate) return null;
    const entries = await tx
      .select()
      .from(ledgerEntries)
      .where(
        and(
          eq(ledgerEntries.userId, userId),
          inArray(ledgerEntries.id, [candidate.existingEntryId, candidate.candidateEntryId]),
        ),
      );
    const entriesById = new Map(entries.map((entry) => [entry.id, entry]));
    const existingEntry = entriesById.get(candidate.existingEntryId);
    const entry = entriesById.get(candidate.candidateEntryId);
    const now = new Date();

    if (!duplicateCandidateIsCurrent(candidate, existingEntry, entry)) {
      await settleStaleDuplicateCandidates(
        tx,
        userId,
        [candidate.existingEntryId, candidate.candidateEntryId],
        now,
      );
      return { ...candidate, status: "stale" as const, resolvedAt: now, updatedAt: now };
    }

    if (action === "keep") {
      if (entry?.aggregationStatus === "review") {
        await tx
          .update(ledgerEntries)
          .set({
            aggregationStatus: candidate.candidateAggregationStatus,
            updatedAt: now,
          })
          .where(and(eq(ledgerEntries.userId, userId), eq(ledgerEntries.id, entry.id)));
      }
    } else if (entry) {
      if (isImportedSource(entry.source)) {
        await insertTombstone(tx, userId, toDomainEntry(entry), "ignored");
      }
      await tx.update(availableItems).set({ status: "planned", linkedEntryId: null, updatedAt: now })
        .where(and(eq(availableItems.userId, userId), eq(availableItems.linkedEntryId, entry.id)));
      await tx
        .delete(ledgerEntries)
        .where(and(eq(ledgerEntries.userId, userId), eq(ledgerEntries.id, entry.id)));
    }

    const [resolved] = await tx
      .update(ledgerDuplicateCandidates)
      .set({ status: action === "keep" ? "kept" : "ignored", resolvedAt: now, updatedAt: now })
      .where(eq(ledgerDuplicateCandidates.id, candidate.id))
      .returning();
    return resolved;
  });
}

export async function restoreLedgerImportTombstone(userId: string, tombstoneId: string) {
  const [tombstone] = await getDb()
    .select({
      id: ledgerImportTombstones.id,
      reason: ledgerImportTombstones.reason,
    })
    .from(ledgerImportTombstones)
    .where(
      and(
        eq(ledgerImportTombstones.userId, userId),
        eq(ledgerImportTombstones.id, tombstoneId),
      ),
    )
    .limit(1);
  if (!tombstone) return null;
  if (tombstone.reason === "cancelled" || tombstone.reason === "refunded") {
    return { id: tombstone.id, restored: false as const, reason: tombstone.reason };
  }
  const [restored] = await getDb()
    .delete(ledgerImportTombstones)
    .where(
      and(
        eq(ledgerImportTombstones.userId, userId),
        eq(ledgerImportTombstones.id, tombstoneId),
      ),
    )
    .returning({ id: ledgerImportTombstones.id });
  return restored ? { ...restored, restored: true as const } : null;
}

export async function previewLedgerClassificationRules(
  userId: string,
  includeLegacy = false,
) {
  const db = getDb();
  const [rows, settingRows] = await Promise.all([
    db.select().from(ledgerEntries).where(eq(ledgerEntries.userId, userId)),
    db.select().from(ledgerSettings).where(eq(ledgerSettings.userId, userId)),
  ]);
  const settings = Object.fromEntries(settingRows.map((row) => [row.key, row.value]));
  const changes = buildClassificationPreview(
    rows.map(toDomainEntry),
    normalizeClassificationRules(settings.classificationRules),
    normalizeMerchantAliases(settings.merchantAliases),
    includeLegacy,
  );
  return {
    changes,
    previewToken: createClassificationPreviewToken(changes, includeLegacy),
  };
}

export async function applyLedgerClassificationRules(
  userId: string,
  previewToken: string,
  includeLegacy = false,
) {
  return getDb().transaction(async (tx) => {
    await lockRecurringLinks(tx, userId);
    const rows = await tx
      .select()
      .from(ledgerEntries)
      .where(eq(ledgerEntries.userId, userId))
      .for("update");
    const settingRows = await tx
      .select()
      .from(ledgerSettings)
      .where(eq(ledgerSettings.userId, userId))
      .for("update");
    const settings = Object.fromEntries(settingRows.map((row) => [row.key, row.value]));
    const rules = normalizeClassificationRules(settings.classificationRules);
    const aliases = normalizeMerchantAliases(settings.merchantAliases);
    const entries = rows.map(toDomainEntry);
    const changes = buildClassificationPreview(entries, rules, aliases, includeLegacy);
    const currentToken = createClassificationPreviewToken(changes, includeLegacy);
    if (currentToken !== previewToken) {
      throw new PublicHttpError(
        409,
        "LEDGER_CLASSIFICATION_PREVIEW_STALE",
        "미리보기 이후 거래나 규칙이 변경되었습니다. 변경 미리보기를 다시 실행해주세요.",
      );
    }
    const rowsById = new Map(rows.map((row) => [row.id, row]));
    const entriesById = new Map(entries.map((entry) => [entry.id, entry]));
    const updatedIds: string[] = [];
    const appliedAt = new Date();

    for (const change of changes) {
      const row = rowsById.get(change.id);
      const before = entriesById.get(change.id);
      if (!row || !before) {
        throw new PublicHttpError(
          409,
          "LEDGER_CLASSIFICATION_PREVIEW_STALE",
          "적용 대상 거래가 변경되었습니다. 변경 미리보기를 다시 실행해주세요.",
        );
      }
      const after = prepareEntryForClassificationRules(before, rules, aliases);
      const [updated] = await tx
        .update(ledgerEntries)
        .set({
          category: after.category,
          aggregationStatus: after.aggregationStatus,
          paymentMethod: after.paymentMethod,
          ...(after.paymentMethod !== "credit-card"
            ? { creditCardId: null, cardPaymentDay: null }
            : {}),
          merchantKey: after.merchantKey,
          canonicalMerchant: after.canonicalMerchant,
          duplicateKey: after.duplicateKey,
          classificationSource: "rule",
          classificationRuleId: after.classificationRuleId,
          classificationConfidence: 100,
          updatedAt: appliedAt,
        })
        .where(
          and(
            eq(ledgerEntries.userId, userId),
            eq(ledgerEntries.id, row.id),
          ),
        )
        .returning();
      if (!updated) {
        throw new PublicHttpError(
          409,
          "LEDGER_CLASSIFICATION_PREVIEW_STALE",
          "적용 중 거래가 변경되었습니다. 변경 미리보기를 다시 실행해주세요.",
        );
      }
      await recordClassificationChange(
        tx,
        userId,
        row,
        updated,
        "rule_reapply",
        after.classificationRuleId ?? undefined,
      );
      updatedIds.push(row.id);
    }
    if (updatedIds.length > 0) {
      const updatedRows = await tx.select().from(ledgerEntries)
        .where(and(eq(ledgerEntries.userId, userId), inArray(ledgerEntries.id, updatedIds)));
      for (const row of updatedRows) {
        await clearInvalidRecurringLinks(tx, userId, toDomainEntry(row), appliedAt);
      }
      await clearInvalidAvailableLinks(tx, userId, updatedRows.map(toDomainEntry), appliedAt);
    }
    return updatedIds;
  });
}

export function readAvailableItems(userId: string, db: LedgerReadDatabase = getDb()) {
  return db
    .select()
    .from(availableItems)
    .where(eq(availableItems.userId, userId))
    .orderBy(asc(availableItems.position));
}

export function readCreditCards(userId: string) {
  return getDb()
    .select()
    .from(creditCards)
    .where(eq(creditCards.userId, userId))
    .orderBy(asc(creditCards.name), asc(creditCards.id))
    .then((rows) => rows.map(toDomainCreditCard));
}

export async function saveCreditCardImportLink(
  userId: string,
  input: { account: string; creditCardId: string | null },
) {
  const { account, creditCardId } = creditCardImportLinkSchema.parse(input);
  return getDb().transaction(async (tx) => {
    // Use the same first lock as imports, ledger edits and recurring decisions so the
    // alias and all affected entries change together, including concurrent imports.
    await lockRecurringLinks(tx, userId);
    await assertCreditCardAssignment(tx, userId, creditCardId, "credit-card");
    const cards = await tx.select().from(creditCards)
      .where(eq(creditCards.userId, userId)).for("update");
    const previousCards = cards.filter((card) => card.importAccounts.includes(account));
    if (previousCards.length > 1) {
      throw new PublicHttpError(409, "CREDIT_CARD_IMPORT_LINK_CONFLICT", "같은 동기화 식별값이 여러 카드에 연결되어 있습니다.");
    }
    const rows = await tx.select().from(ledgerEntries).where(and(
      eq(ledgerEntries.userId, userId), eq(ledgerEntries.source, "hyundai-card"),
      eq(ledgerEntries.account, account),
    )).for("update");
    // A saved alias may outlive deleted import rows. Allow its removal, but never
    // establish or reassign an identity which the user has not actually imported.
    if (rows.length === 0 && (creditCardId !== null || previousCards.length === 0)) {
      throw new PublicHttpError(404, "CARD_IMPORT_ACCOUNT_NOT_FOUND", "동기화 내역에 있는 현대카드 식별값을 선택해주세요.");
    }
    const previousCardId = previousCards[0]?.id ?? null;
    const updatedAt = new Date();
    for (const card of cards) {
      const aliases = card.importAccounts.filter((value) => value !== account);
      if (card.id === creditCardId) aliases.push(account);
      if (aliases.length > 100) {
        throw new PublicHttpError(400, "CREDIT_CARD_IMPORT_LINK_LIMIT", "카드당 동기화 식별값은 최대 100개까지 연결할 수 있습니다.");
      }
      if (aliases.length === card.importAccounts.length && aliases.every((value) => card.importAccounts.includes(value))) continue;
      await tx.update(creditCards).set({ importAccounts: aliases, updatedAt })
        .where(and(eq(creditCards.userId, userId), eq(creditCards.id, card.id)));
    }
    const eligibleRows = rows.filter((row) =>
      row.paymentMethod === "credit-card" && row.cardPaymentDay === null &&
      (row.creditCardId === null || row.creditCardId === previousCardId || row.creditCardId === creditCardId),
    );
    const changedIds = eligibleRows.filter((row) =>
      creditCardId === null
        ? previousCardId !== null && row.creditCardId === previousCardId
        : row.creditCardId !== creditCardId,
    ).map((row) => row.id);
    if (changedIds.length > 0) {
      const updated = await tx.update(ledgerEntries).set({ creditCardId, cardPaymentDay: null, updatedAt })
        .where(and(eq(ledgerEntries.userId, userId), inArray(ledgerEntries.id, changedIds))).returning();
      for (const row of updated) await clearInvalidRecurringLinks(tx, userId, toDomainEntry(row), updatedAt);
    }
    return { updatedCount: changedIds.length, skippedCount: rows.length - eligibleRows.length };
  });
}

export async function createCreditCard(
  userId: string,
  input: Omit<CreditCard, "id" | "importAccounts">,
) {
  assertValidCreditCardCatalogId(input.catalogCardId);
  try {
    return await getDb().transaction(async (tx) => {
      await lockRecurringLinks(tx, userId);
      await assertUniqueCreditCardName(tx, userId, input.name);
      await assertUniqueCreditCardCatalogId(tx, userId, input.catalogCardId);
      const [card] = await tx
        .insert(creditCards)
        .values({
          userId, ...toStorageCreditCard(input), name: input.name,
          statementClosingDay: input.statementClosingDay, paymentDay: input.paymentDay,
        })
        .returning();
      return toDomainCreditCard(card);
    });
  } catch (error) {
    throw creditCardWriteError(error);
  }
}

export async function updateCreditCard(
  userId: string,
  creditCardId: string,
  input: Partial<Omit<CreditCard, "id" | "importAccounts">>,
) {
  assertValidCreditCardCatalogId(input.catalogCardId);
  try {
    return await getDb().transaction(async (tx) => {
      await lockRecurringLinks(tx, userId);
      const [existing] = await tx
        .select()
        .from(creditCards)
        .where(and(eq(creditCards.userId, userId), eq(creditCards.id, creditCardId)))
        .limit(1).for("update");
      if (!existing) return null;
      if (existing.catalogCardId && input.catalogCardId !== undefined && input.catalogCardId !== existing.catalogCardId) {
        throw new PublicHttpError(400, "CREDIT_CARD_CATALOG_IMMUTABLE", "등록한 카드 상품은 변경하거나 해제할 수 없습니다.");
      }
      let catalogCardId = input.catalogCardId ?? existing.catalogCardId;
      if (input.name !== undefined) {
        await assertUniqueCreditCardName(tx, userId, input.name, creditCardId);
        if (!catalogCardId && input.name !== existing.name) {
          catalogCardId = await inferLegacyCreditCardCatalogId(tx, userId, existing.name);
        }
      }
      await assertUniqueCreditCardCatalogId(tx, userId, catalogCardId, creditCardId);
      const [card] = await tx
        .update(creditCards)
        .set({ ...toStorageCreditCard(input), catalogCardId, updatedAt: new Date() })
        .where(and(eq(creditCards.userId, userId), eq(creditCards.id, creditCardId)))
        .returning();
      return card ? toDomainCreditCard(card) : null;
    });
  } catch (error) {
    throw creditCardWriteError(error);
  }
}

export async function deleteCreditCard(userId: string, creditCardId: string) {
  try {
    return await getDb().transaction(async (tx) => {
      await lockRecurringLinks(tx, userId);
      const [existing] = await tx
        .select({ id: creditCards.id, importAccounts: creditCards.importAccounts })
        .from(creditCards)
        .where(and(eq(creditCards.userId, userId), eq(creditCards.id, creditCardId)))
        .limit(1);
      if (!existing) return null;
      const [linkedEntry, linkedAvailableItem] = await Promise.all([
        tx
          .select({ id: ledgerEntries.id })
          .from(ledgerEntries)
          .where(
            and(
              eq(ledgerEntries.userId, userId),
              eq(ledgerEntries.creditCardId, creditCardId),
            ),
          )
          .limit(1),
        tx
          .select({ id: availableItems.id })
          .from(availableItems)
          .where(
            and(
              eq(availableItems.userId, userId),
              eq(availableItems.creditCardId, creditCardId),
            ),
          )
          .limit(1),
      ]);
      if (linkedEntry.length > 0 || linkedAvailableItem.length > 0 || existing.importAccounts.length > 0) {
        throw creditCardInUseError();
      }
      await tx
        .delete(creditCards)
        .where(and(eq(creditCards.userId, userId), eq(creditCards.id, creditCardId)));
      return { id: creditCardId };
    });
  } catch (error) {
    if (hasDatabaseCode(error, "23503")) throw creditCardInUseError();
    throw error;
  }
}

export async function replaceAvailableItems(
  userId: string,
  items: Array<{
    id?: string;
    date?: string | null;
    name: string;
    amount: number;
    kind: string;
    paymentMethod: string;
    cardPaymentDay?: number | null;
    creditCardId?: string | null;
    memo?: string | null;
  }>,
) {
  await getDb().transaction(async (tx) => {
    await lockRecurringLinks(tx, userId);
    const resolvedItems = await tx.select({ id: availableItems.id }).from(availableItems).where(and(eq(availableItems.userId, userId), ne(availableItems.status, "planned"))).limit(1);
    if (resolvedItems.length) throw new PublicHttpError(409, "AVAILABLE_HISTORY_EXISTS", "처리 이력이 있어 전체 교체할 수 없습니다. 항목별로 저장해주세요.");
    await assertAvailableCreditCardAssignments(tx, userId, items);
    await tx.delete(availableItems).where(eq(availableItems.userId, userId));
    if (items.length > 0) {
      await tx.insert(availableItems).values(
        items.map((item, position) => ({
          id: item.id ?? `available-${crypto.randomUUID()}`,
          userId,
          ...item,
          ...(item.creditCardId ? { cardPaymentDay: null } : {}),
          position,
        })),
      );
    }
  });
  return readAvailableItems(userId);
}

function normalizeCardMatchText(value: string) {
  return value.replace(/\s+/g, "").toLowerCase();
}

/**
 * Card names have no minimum meaningful length, so a card registered as "M" would otherwise
 * swallow every imported row through a substring match.
 */
const MIN_CARD_NAME_MATCH_LENGTH = 3;

/**
 * Statement files name the card in `account` ("현대카드 M BOOST") but carry no card id, so
 * without this the entry falls back to the default payment day and the cash flow forecast
 * bills it up to a month early. Matching is anchored at the start and an ambiguous result is
 * left unlinked on purpose — a wrong card is worse than no card.
 */
export function matchImportedCreditCardId(
  account: string,
  cards: readonly Pick<CreditCard, "id" | "name" | "importAccounts">[],
) {
  const aliasMatches = cards.filter((card) => card.importAccounts?.includes(account));
  if (aliasMatches.length > 0) return aliasMatches.length === 1 ? aliasMatches[0].id : null;
  // A masked number is an identity, never a product-name prefix. Full numbers likewise
  // must not be mistaken for a card name by the legacy fallback.
  if (/[*•●]/.test(account) || /\d{4}(?:[\s-]?\d{4}){2,}/.test(account)) return null;
  const normalizedAccount = normalizeCardMatchText(account);
  if (normalizedAccount.length < MIN_CARD_NAME_MATCH_LENGTH) return null;
  const matches = cards.filter((card) => {
    const name = normalizeCardMatchText(card.name);
    if (name.length < MIN_CARD_NAME_MATCH_LENGTH) return false;
    return normalizedAccount.startsWith(name) || name.startsWith(normalizedAccount);
  });
  return matches.length === 1 ? matches[0].id : null;
}

function prepareImportedEntry(
  entry: LedgerEntry,
  source: Exclude<EntrySource, "manual">,
  fileName: string,
  syncedAt: Date | null,
  rules: readonly ClassificationRule[],
  aliases: readonly MerchantAlias[],
  creditCards: readonly Pick<CreditCard, "id" | "name" | "importAccounts">[] = [],
) {
  const aliased = applyOrderedMerchantAliasesToEntry({
    ...entry,
    source,
    sourceFileName: fileName,
    ...(syncedAt ? { syncedAt } : {}),
  }, aliases);
  const aliasIdentity = buildLedgerIdentityFromEntry(aliased);
  const classified = applyOrderedClassificationRulesToEntry(
    {
      ...aliased,
      merchantKey: aliasIdentity.merchantKey,
      duplicateKey: aliasIdentity.duplicateKey,
    },
    rules,
  );
  // Match after rules can switch the payment method, while preserving explicit card or
  // per-entry billing choices instead of replacing them with an automatic match.
  const matchedCreditCardId =
    classified.paymentMethod === "credit-card" && !classified.creditCardId && classified.cardPaymentDay == null
      ? matchImportedCreditCardId(classified.account, creditCards)
      : null;
  return matchedCreditCardId
    ? { ...classified, creditCardId: matchedCreditCardId, cardPaymentDay: null }
    : classified;
}

function prepareEntryForClassificationRules(
  entry: LedgerEntry,
  rules: readonly ClassificationRule[],
  aliases: readonly MerchantAlias[],
) {
  const aliased = applyOrderedMerchantAliasesToEntry(entry, aliases);
  const identity = buildLedgerIdentityFromEntry(aliased);
  return applyOrderedClassificationRulesToEntry(
    { ...aliased, duplicateKey: identity.duplicateKey },
    rules,
  );
}

function toDomainEntry(row: typeof ledgerEntries.$inferSelect): LedgerEntry {
  return {
    ...row,
    kind: row.kind as EntryKind,
    cadence: row.cadence as EntryCadence,
    category: row.category as Category,
    repeat: row.repeat as EntryRepeat,
    paymentMethod: row.paymentMethod as EntryPaymentMethod | null,
    cardPaymentDay: row.cardPaymentDay,
    creditCardId: row.creditCardId,
    aggregationStatus: row.aggregationStatus as EntryAggregationStatus | null,
    source: row.source as EntrySource | null,
    classificationSource: row.classificationSource as EntryClassificationSource,
    installment: row.installment as LedgerEntry["installment"],
    loan: row.loan as LedgerEntry["loan"],
  };
}

function toDomainCreditCard(row: typeof creditCards.$inferSelect): CreditCard {
  return {
    id: row.id,
    name: row.name,
    catalogCardId: row.catalogCardId,
    importAccounts: row.importAccounts,
    monthlyTargetAmount: row.monthlyTargetAmount,
    statementClosingDay: row.statementClosingDay,
    paymentDay: row.paymentDay,
  };
}

function toStorageCreditCard(input: Partial<Omit<CreditCard, "id" | "importAccounts">>) {
  return {
    ...(input.name !== undefined ? { name: input.name } : {}),
    ...(input.catalogCardId !== undefined ? { catalogCardId: input.catalogCardId } : {}),
    ...(input.statementClosingDay !== undefined ? { statementClosingDay: input.statementClosingDay } : {}),
    ...(input.paymentDay !== undefined ? { paymentDay: input.paymentDay } : {}),
    ...(input.monthlyTargetAmount !== undefined ? { monthlyTargetAmount: input.monthlyTargetAmount } : {}),
  };
}

type DuplicateEntrySummary = Pick<LedgerEntry, "id" | "title" | "amount" | "date" | "source">;

function toDomainDuplicateCandidate(
  row: typeof ledgerDuplicateCandidates.$inferSelect,
  entriesById: Map<string, DuplicateEntrySummary>,
): LedgerDuplicateCandidate {
  const existing = entriesById.get(row.existingEntryId);
  const candidate = entriesById.get(row.candidateEntryId);
  return {
    ...row,
    status: row.status as LedgerDuplicateCandidate["status"],
    candidateAggregationStatus:
      row.candidateAggregationStatus as EntryAggregationStatus,
    existingEntry: existing ? duplicateEntrySummary(existing) : undefined,
    candidateEntry: candidate ? duplicateEntrySummary(candidate) : undefined,
  };
}

function duplicateEntrySummary(entry: DuplicateEntrySummary) {
  return {
    id: entry.id,
    title: entry.title,
    amount: entry.amount,
    date: entry.date,
    source: entry.source,
  };
}

function toStorageEntry(input: Partial<LedgerEntry>) {
  return {
    ...(input.id !== undefined ? { id: input.id } : {}),
    ...(input.title !== undefined ? { title: input.title } : {}),
    ...(input.amount !== undefined ? { amount: input.amount } : {}),
    ...(input.kind !== undefined ? { kind: input.kind } : {}),
    ...(input.cadence !== undefined ? { cadence: input.cadence } : {}),
    ...(input.category !== undefined ? { category: input.category } : {}),
    ...(input.date !== undefined ? { date: input.date } : {}),
    ...(input.repeat !== undefined ? { repeat: input.repeat } : {}),
    ...(input.skippedOccurrenceDates !== undefined ? { skippedOccurrenceDates: input.skippedOccurrenceDates } : {}),
    ...(input.occurrenceDay !== undefined ? { occurrenceDay: input.occurrenceDay } : {}),
    ...(input.endDate !== undefined ? { endDate: input.endDate } : {}),
    ...(input.account !== undefined ? { account: input.account } : {}),
    ...(input.memo !== undefined ? { memo: input.memo } : {}),
    ...(input.settled !== undefined ? { settled: input.settled } : {}),
    ...(input.paymentMethod !== undefined ? { paymentMethod: input.paymentMethod } : {}),
    ...(input.cardPaymentDay !== undefined ? { cardPaymentDay: input.cardPaymentDay } : {}),
    ...(input.creditCardId !== undefined ? { creditCardId: input.creditCardId } : {}),
    ...(input.aggregationStatus !== undefined ? { aggregationStatus: input.aggregationStatus } : {}),
    ...(input.source !== undefined ? { source: input.source } : {}),
    ...(input.sourceKey !== undefined ? { sourceKey: input.sourceKey } : {}),
    ...(input.fingerprint !== undefined ? { fingerprint: input.fingerprint } : {}),
    ...(input.duplicateKey !== undefined ? { duplicateKey: input.duplicateKey } : {}),
    ...(input.merchantKey !== undefined ? { merchantKey: input.merchantKey } : {}),
    ...(input.canonicalMerchant !== undefined ? { canonicalMerchant: input.canonicalMerchant } : {}),
    ...(input.classificationSource !== undefined && input.classificationSource !== null
      ? { classificationSource: input.classificationSource }
      : {}),
    ...(input.classificationRuleId !== undefined ? { classificationRuleId: input.classificationRuleId } : {}),
    ...(input.classificationConfidence !== undefined ? { classificationConfidence: input.classificationConfidence } : {}),
    ...(input.sourceFileName !== undefined ? { sourceFileName: input.sourceFileName } : {}),
    ...(input.syncedAt !== undefined ? { syncedAt: input.syncedAt } : {}),
    ...(input.installment !== undefined ? { installment: input.installment } : {}),
    ...(input.loan !== undefined ? { loan: input.loan } : {}),
  };
}

function toInsertEntry(userId: string, input: LedgerEntry) {
  return {
    userId,
    id: input.id,
    title: input.title,
    amount: input.amount,
    kind: input.kind,
    cadence: input.cadence,
    category: input.category,
    date: input.date,
    repeat: input.repeat,
    skippedOccurrenceDates: input.skippedOccurrenceDates ?? [],
    occurrenceDay: input.occurrenceDay,
    endDate: input.endDate,
    account: input.account,
    memo: input.memo,
    settled: input.settled,
    paymentMethod: input.paymentMethod,
    cardPaymentDay: input.cardPaymentDay,
    creditCardId: input.creditCardId,
    aggregationStatus: input.aggregationStatus,
    source: input.source,
    sourceKey: input.sourceKey,
    fingerprint: input.fingerprint,
    duplicateKey: input.duplicateKey,
    merchantKey: input.merchantKey,
    canonicalMerchant: input.canonicalMerchant,
    classificationSource: input.classificationSource ?? "legacy",
    classificationRuleId: input.classificationRuleId,
    classificationConfidence: input.classificationConfidence,
    sourceFileName: input.sourceFileName,
    syncedAt: input.syncedAt instanceof Date
      ? input.syncedAt
      : input.syncedAt
        ? new Date(input.syncedAt)
        : undefined,
    installment: input.installment as Record<string, unknown> | null | undefined,
    loan: input.loan as Record<string, unknown> | null | undefined,
  };
}

async function assertCreditCardAssignment(
  db: LedgerReadDatabase,
  userId: string,
  creditCardId: string | null | undefined,
  paymentMethod: string | null | undefined,
) {
  if (!creditCardId) return;
  if (paymentMethod !== "credit-card") {
    throw new PublicHttpError(
      400,
      "CREDIT_CARD_PAYMENT_METHOD_REQUIRED",
      "등록 카드는 신용카드 결제수단에만 연결할 수 있습니다.",
    );
  }
  const [card] = await db
    .select({ id: creditCards.id })
    .from(creditCards)
    .where(and(eq(creditCards.userId, userId), eq(creditCards.id, creditCardId)))
    .limit(1);
  if (!card) {
    throw new PublicHttpError(400, "CREDIT_CARD_NOT_FOUND", "등록된 신용카드를 찾을 수 없습니다.");
  }
}

async function assertAvailableCreditCardAssignments(
  db: LedgerReadDatabase,
  userId: string,
  items: Array<{ paymentMethod: string; creditCardId?: string | null }>,
) {
  const ids = [...new Set(items.flatMap((item) => item.creditCardId ? [item.creditCardId] : []))];
  if (ids.length === 0) return;
  if (items.some((item) => item.creditCardId && item.paymentMethod !== "credit-card")) {
    throw new PublicHttpError(
      400,
      "CREDIT_CARD_PAYMENT_METHOD_REQUIRED",
      "등록 카드는 신용카드 결제수단에만 연결할 수 있습니다.",
    );
  }
  const ownedCards = await db
    .select({ id: creditCards.id })
    .from(creditCards)
    .where(and(eq(creditCards.userId, userId), inArray(creditCards.id, ids)));
  if (ownedCards.length !== ids.length) {
    throw new PublicHttpError(400, "CREDIT_CARD_NOT_FOUND", "등록된 신용카드를 찾을 수 없습니다.");
  }
}

async function assertUniqueCreditCardName(
  db: LedgerReadDatabase,
  userId: string,
  name: string,
  exceptId?: string,
) {
  const condition = and(
    eq(creditCards.userId, userId),
    eq(creditCards.name, name),
    ...(exceptId ? [ne(creditCards.id, exceptId)] : []),
  );
  const [existing] = await db
    .select({ id: creditCards.id })
    .from(creditCards)
    .where(condition)
    .limit(1);
  if (existing) {
    throw new PublicHttpError(409, "CREDIT_CARD_NAME_CONFLICT", "같은 이름의 신용카드가 이미 있습니다.");
  }
}

function assertValidCreditCardCatalogId(catalogCardId: string | null | undefined) {
  if (catalogCardId != null && !CREDIT_CARD_CATALOG.some((card) => card.id === catalogCardId)) {
    throw new PublicHttpError(400, "CREDIT_CARD_CATALOG_INVALID", "지원하지 않는 카드 상품입니다.");
  }
}

async function assertUniqueCreditCardCatalogId(
  db: LedgerReadDatabase,
  userId: string,
  catalogCardId: string | null | undefined,
  exceptId?: string,
) {
  if (!catalogCardId) return;
  const [existing] = await db.select({ id: creditCards.id }).from(creditCards).where(and(
    eq(creditCards.userId, userId),
    eq(creditCards.catalogCardId, catalogCardId),
    ...(exceptId ? [ne(creditCards.id, exceptId)] : []),
  )).limit(1);
  if (existing) throw creditCardCatalogConflictError();
}

async function inferLegacyCreditCardCatalogId(db: LedgerReadDatabase, userId: string, originalName: string) {
  const normalizedName = originalName.trim().toLowerCase();
  const product = CREDIT_CARD_CATALOG.find((card) => card.name.toLowerCase() === normalizedName);
  if (!product) return null;
  const cards = await db.select({ name: creditCards.name, catalogCardId: creditCards.catalogCardId })
    .from(creditCards).where(eq(creditCards.userId, userId));
  // Old backups can restore cards without product IDs. Only preserve an unambiguous
  // original product; an arbitrary new display name must never claim an identity.
  return cards.filter((card) => card.name.trim().toLowerCase() === normalizedName).length === 1 &&
    !cards.some((card) => card.catalogCardId === product.id) ? product.id : null;
}

function creditCardCatalogConflictError() {
  return new PublicHttpError(409, "CREDIT_CARD_CATALOG_CONFLICT", "이미 등록한 카드 상품입니다. 등록된 카드의 결제 정보를 수정해주세요.");
}

function creditCardWriteError(error: unknown) {
  if (hasDatabaseCode(error, "23505")) {
    if (hasDatabaseConstraint(error, "credit_cards_user_catalog_unique")) {
      return creditCardCatalogConflictError();
    }
    if (hasDatabaseConstraint(error, "credit_cards_user_name_unique")) {
      return new PublicHttpError(409, "CREDIT_CARD_NAME_CONFLICT", "같은 이름의 신용카드가 이미 있습니다.");
    }
  }
  return error;
}

function hasDatabaseConstraint(error: unknown, name: string): boolean {
  if (!error || typeof error !== "object") return false;
  if ("constraint_name" in error && error.constraint_name === name) return true;
  if ("constraint" in error && error.constraint === name) return true;
  return "cause" in error && hasDatabaseConstraint(error.cause, name);
}

function creditCardInUseError() {
  return new PublicHttpError(
    409,
    "CREDIT_CARD_IN_USE",
    "연결된 원장 또는 가용현금 항목이 있어 카드를 삭제할 수 없습니다.",
  );
}

function hasDatabaseCode(error: unknown, code: string): boolean {
  if (!error || typeof error !== "object") return false;
  if ("code" in error && error.code === code) return true;
  return "cause" in error && hasDatabaseCode(error.cause, code);
}

function objectValue(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function hasClassificationChange(before: LedgerEntry, input: Partial<LedgerEntry>) {
  return (input.category !== undefined && input.category !== before.category) ||
    (input.aggregationStatus !== undefined &&
      input.aggregationStatus !== getEntryAggregationStatus(before)) ||
    (input.paymentMethod !== undefined &&
      input.paymentMethod !== getEntryPaymentMethod(before));
}

function isImportedSource(source: string | null | undefined): source is LedgerImportSource {
  return source === "hyundai-card" || source === "kb-bank";
}

function isProtectedClassification(source: EntryClassificationSource | null | undefined) {
  return source === "manual" || source === "legacy";
}

async function readPeriodClassificationSuggestions(
  db: LedgerReadDatabase,
  userId: string,
  historyRows: Array<typeof ledgerClassificationHistory.$inferSelect>,
) {
  const missingNameKeys = [...new Set(historyRows.flatMap((row) => {
    const name = objectValue(row.afterValue).merchantName;
    return row.merchantKey && !(typeof name === "string" && name.trim()) ? [row.merchantKey] : [];
  }))];
  const historyMerchants = missingNameKeys.length > 0
    ? await readHistoricalMerchantNames(db, userId, missingNameKeys)
    : [];
  const historySamples = toClassificationHistorySamples(historyRows, historyMerchants);
  if (historySamples.length > 0) return buildClassificationSuggestions([], historySamples);

  // Aggregate raw values in PostgreSQL, then keep JavaScript's exact NFKC, Unicode
  // punctuation/symbol and payment-method rules. Even singleton groups can merge.
  const ranked = db.select({
    ...ledgerMerchantProjection(),
    account: ledgerEntries.account,
    category: ledgerEntries.category,
    aggregationStatus: ledgerEntries.aggregationStatus,
    paymentMethod: ledgerEntries.paymentMethod,
    source: ledgerEntries.source,
  }).from(ledgerEntries).where(and(
    eq(ledgerEntries.userId, userId),
    ne(ledgerEntries.category, "기타"),
    ne(ledgerEntries.classificationSource, "parser"),
  )).as("classification_sources");
  const groups = await db.select({
    merchantKey: ranked.merchantKey,
    merchantName: ranked.merchantName,
    account: ranked.account,
    category: ranked.category,
    aggregationStatus: ranked.aggregationStatus,
    paymentMethod: ranked.paymentMethod,
    source: ranked.source,
    sampleCount: sql<number>`count(*)::int`,
    lastPosition: sql<number>`max(${ranked.position})::int`,
  }).from(ranked).groupBy(
    ranked.merchantKey, ranked.merchantName, ranked.account, ranked.category,
    ranked.aggregationStatus, ranked.paymentMethod, ranked.source,
  ).orderBy(sql`min(${ranked.position})`);
  return buildClassificationSuggestionsFromSamples(groups.map((group) => ({
    merchantKey: group.merchantKey || normalizeMerchantKey(group.merchantName),
    merchantName: group.merchantName,
    category: group.category as Category,
    aggregationStatus: getEntryAggregationStatus({ aggregationStatus: group.aggregationStatus }),
    paymentMethod: getEntryPaymentMethod({ account: group.account, source: group.source as EntrySource | null, paymentMethod: group.paymentMethod }),
    sampleCount: group.sampleCount,
    lastPosition: group.lastPosition,
  })));
}

function ledgerMerchantProjection() {
  return {
    merchantKey: sql<string | null>`nullif(${ledgerEntries.merchantKey}, '')`.as("merchant_key"),
    merchantName: sql<string>`coalesce(nullif(${ledgerEntries.canonicalMerchant}, ''), ${ledgerEntries.title})`.as("merchant_name"),
    // The reader uses the same stable ordering. Preserve both first group appearance
    // and last merchant label without bringing transaction IDs or rows into the app.
    position: sql<number>`row_number() over (order by ${ledgerEntries.date} desc, ${ledgerEntries.id} asc)`.as("source_position"),
  };
}

async function readHistoricalMerchantNames(db: LedgerReadDatabase, userId: string, keys: string[]) {
  const ranked = db.select(ledgerMerchantProjection()).from(ledgerEntries).where(and(
    eq(ledgerEntries.userId, userId),
    or(inArray(ledgerEntries.merchantKey, keys), isNull(ledgerEntries.merchantKey), eq(ledgerEntries.merchantKey, "")),
  )).as("historical_merchants");
  const groups = await db.select({ merchantKey: ranked.merchantKey, merchantName: ranked.merchantName })
    .from(ranked).groupBy(ranked.merchantKey, ranked.merchantName)
    .orderBy(sql`max(${ranked.position})`);
  const wantedKeys = new Set(keys);
  return groups.filter((group) => wantedKeys.has(group.merchantKey || normalizeMerchantKey(group.merchantName)))
    .map((group) => ({ merchantKey: group.merchantKey, canonicalMerchant: group.merchantName, title: group.merchantName }));
}

function toClassificationHistorySamples(
  rows: Array<typeof ledgerClassificationHistory.$inferSelect>,
  entries: readonly Pick<LedgerEntry, "merchantKey" | "canonicalMerchant" | "title">[],
) {
  const merchantNames = new Map(
    entries.flatMap((entry) => {
      const key = entry.merchantKey || normalizeMerchantKey(entry.canonicalMerchant || entry.title);
      return key ? [[key, entry.canonicalMerchant || entry.title] as const] : [];
    }),
  );
  return rows.flatMap((row): ClassificationHistorySample[] => {
    const after = objectValue(row.afterValue);
    const category = CATEGORIES.includes(after.category as Category)
      ? after.category as Category
      : null;
    const aggregationStatus = normalizeAggregationStatus(after.aggregationStatus);
    const paymentMethod = normalizePaymentMethod(after.paymentMethod);
    const merchantKey = row.merchantKey ?? "";
    const merchantName = typeof after.merchantName === "string" && after.merchantName.trim()
      ? after.merchantName.trim()
      : merchantNames.get(merchantKey);
    if (!category || !aggregationStatus || !paymentMethod || !merchantKey || !merchantName) return [];
    return [{
      entryId: row.entryId,
      merchantKey,
      merchantName,
      category,
      aggregationStatus,
      paymentMethod,
    }];
  });
}

function buildClassificationPreview(
  entries: readonly LedgerEntry[],
  rules: readonly ClassificationRule[],
  aliases: readonly MerchantAlias[],
  includeLegacy: boolean,
) {
  return entries.flatMap((entry) => {
    if (!canReapplyClassification(entry.classificationSource, includeLegacy)) return [];
    const classified = prepareEntryForClassificationRules(entry, rules, aliases);
    if (classified.classificationSource !== "rule" || !classificationChanged(entry, classified)) {
      return [];
    }
    return [{
      id: entry.id,
      title: entry.title,
      date: entry.date,
      protected: isProtectedClassification(entry.classificationSource),
      before: classificationSnapshot(entry),
      after: classificationSnapshot(classified),
      ruleId: classified.classificationRuleId,
    }];
  });
}

function createClassificationPreviewToken(
  changes: ReturnType<typeof buildClassificationPreview>,
  includeLegacy: boolean,
) {
  const stableChanges = [...changes].sort((left, right) => left.id.localeCompare(right.id));
  return createHash("sha256")
    .update(JSON.stringify({ includeLegacy, changes: stableChanges }))
    .digest("hex");
}

function canReapplyClassification(
  source: EntryClassificationSource | null | undefined,
  includeLegacy: boolean,
) {
  if (source === "manual") return false;
  return source !== "legacy" || includeLegacy;
}

function classificationSnapshot(entry: LedgerEntry) {
  return {
    category: entry.category,
    aggregationStatus: getEntryAggregationStatus(entry as LedgerEntry),
    paymentMethod: getEntryPaymentMethod(entry),
    classificationSource: entry.classificationSource ?? null,
    classificationRuleId: entry.classificationRuleId ?? null,
    merchantName: entry.canonicalMerchant ?? entry.title,
  };
}

function classificationChanged(left: LedgerEntry, right: LedgerEntry) {
  return JSON.stringify(classificationSnapshot(left)) !== JSON.stringify(classificationSnapshot(right));
}

async function recordClassificationChange(
  tx: Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0],
  userId: string,
  before: typeof ledgerEntries.$inferSelect,
  after: typeof ledgerEntries.$inferSelect,
  reason: string,
  ruleId?: string,
) {
  const change = classificationChangeValues(userId, before, after, reason, ruleId);
  if (change) await tx.insert(ledgerClassificationHistory).values(change);
}

function classificationChangeValues(
  userId: string,
  before: typeof ledgerEntries.$inferSelect,
  after: typeof ledgerEntries.$inferSelect,
  reason: string,
  ruleId?: string,
): typeof ledgerClassificationHistory.$inferInsert | undefined {
  const beforeEntry = toDomainEntry(before);
  const afterEntry = toDomainEntry(after);
  if (!classificationChanged(beforeEntry, afterEntry)) return;
  return {
    userId,
    entryId: after.id,
    merchantKey: after.merchantKey,
    beforeValue: classificationSnapshot(beforeEntry),
    afterValue: classificationSnapshot(afterEntry),
    reason,
    ruleId,
  };
}

function duplicateCandidateIsCurrent(
  candidate: typeof ledgerDuplicateCandidates.$inferSelect,
  existingEntry: typeof ledgerEntries.$inferSelect | undefined,
  candidateEntry: typeof ledgerEntries.$inferSelect | undefined,
) {
  return Boolean(
    existingEntry?.repeat === "none" && candidateEntry?.repeat === "none" &&
    existingEntry?.duplicateKey &&
    candidateEntry?.duplicateKey &&
    candidate.duplicateKey === existingEntry.duplicateKey &&
    candidate.duplicateKey === candidateEntry.duplicateKey,
  );
}

async function settleStaleDuplicateCandidates(
  tx: Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0],
  userId: string,
  relatedEntryIds: string[] | undefined,
  resolvedAt: Date,
) {
  const pendingCondition = relatedEntryIds && relatedEntryIds.length > 0
    ? and(
        eq(ledgerDuplicateCandidates.userId, userId),
        eq(ledgerDuplicateCandidates.status, "pending"),
        or(
          inArray(ledgerDuplicateCandidates.existingEntryId, relatedEntryIds),
          inArray(ledgerDuplicateCandidates.candidateEntryId, relatedEntryIds),
        ),
      )
    : and(
        eq(ledgerDuplicateCandidates.userId, userId),
        eq(ledgerDuplicateCandidates.status, "pending"),
      );
  const candidates = await tx
    .select()
    .from(ledgerDuplicateCandidates)
    .where(pendingCondition);
  if (candidates.length === 0) return 0;

  const entryIds = [...new Set(candidates.flatMap((candidate) => [
    candidate.existingEntryId,
    candidate.candidateEntryId,
  ]))];
  const entries = await tx
    .select()
    .from(ledgerEntries)
    .where(and(eq(ledgerEntries.userId, userId), inArray(ledgerEntries.id, entryIds)));
  const entriesById = new Map(entries.map((entry) => [entry.id, entry]));
  const staleCandidates = candidates.filter((candidate) =>
    !duplicateCandidateIsCurrent(
      candidate,
      entriesById.get(candidate.existingEntryId),
      entriesById.get(candidate.candidateEntryId),
    ));
  if (staleCandidates.length === 0) return 0;

  await tx
    .update(ledgerDuplicateCandidates)
    .set({ status: "stale", resolvedAt, updatedAt: resolvedAt })
    .where(inArray(ledgerDuplicateCandidates.id, staleCandidates.map((candidate) => candidate.id)));

  const restorationByEntryId = new Map<string, EntryAggregationStatus>();
  for (const candidate of staleCandidates) {
    if (!restorationByEntryId.has(candidate.candidateEntryId)) {
      restorationByEntryId.set(
        candidate.candidateEntryId,
        candidate.candidateAggregationStatus as EntryAggregationStatus,
      );
    }
  }
  const candidateEntryIds = [...restorationByEntryId.keys()];
  const remainingPending = new Set(
    (await tx
      .select({ candidateEntryId: ledgerDuplicateCandidates.candidateEntryId })
      .from(ledgerDuplicateCandidates)
      .where(
        and(
          eq(ledgerDuplicateCandidates.userId, userId),
          eq(ledgerDuplicateCandidates.status, "pending"),
          inArray(ledgerDuplicateCandidates.candidateEntryId, candidateEntryIds),
        ),
      ))
      .map((candidate) => candidate.candidateEntryId),
  );
  for (const [entryId, aggregationStatus] of restorationByEntryId) {
    if (remainingPending.has(entryId)) continue;
    await tx
      .update(ledgerEntries)
      .set({ aggregationStatus, updatedAt: resolvedAt })
      .where(
        and(
          eq(ledgerEntries.userId, userId),
          eq(ledgerEntries.id, entryId),
          eq(ledgerEntries.aggregationStatus, "review"),
        ),
      );
  }
  return staleCandidates.length;
}

async function lockRecurringLinks(tx: LedgerRepositoryTransaction, userId: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`ledger-recurring:${userId}`}, 0))`);
}

async function clearInvalidRecurringLinks(
  tx: LedgerRepositoryTransaction, userId: string, recurring: LedgerEntry, updatedAt: Date,
) {
  const cards = await tx.select().from(creditCards).where(eq(creditCards.userId, userId));
  // An edited actual transaction can invalidate its own link as well.
  if (recurring.recurringEntryId && recurring.recurringOccurrenceDate) {
    const [parent] = await tx.select().from(ledgerEntries).where(and(
      eq(ledgerEntries.userId, userId), eq(ledgerEntries.id, recurring.recurringEntryId),
    ));
    const date = recurring.recurringOccurrenceDate;
    const scheduled = parent ? getRawOccurrenceByIdentity(toDomainEntry(parent), date, cards) : undefined;
    const [actual] = getRawOccurrences([recurring], recurring.date, recurring.date, cards);
    if (!scheduled || !actual || !canLinkRecurringOccurrence(scheduled, actual)) {
      await clearRecurringLinks(tx, userId, [recurring.id], updatedAt);
    }
  }
  const links = await tx.select().from(ledgerEntries)
    .where(and(eq(ledgerEntries.userId, userId), eq(ledgerEntries.recurringEntryId, recurring.id)));
  const invalidIds = links.filter((row) => {
    const date = row.recurringOccurrenceDate!;
    const scheduled = getRawOccurrenceByIdentity(recurring, date, cards);
    const [actual] = getRawOccurrences([toDomainEntry(row)], row.date, row.date, cards);
    return !scheduled || !actual || !canLinkRecurringOccurrence(scheduled, actual);
  }).map((row) => row.id);
  if (invalidIds.length > 0) await clearRecurringLinks(tx, userId, invalidIds, updatedAt);
}

async function clearRecurringLinks(
  tx: LedgerRepositoryTransaction, userId: string, entryIds: string[], updatedAt: Date,
) {
  await tx.update(ledgerEntries).set({
    recurringEntryId: null, recurringOccurrenceDate: null, recurringDecision: null, updatedAt,
  }).where(and(eq(ledgerEntries.userId, userId), or(
    inArray(ledgerEntries.id, entryIds), inArray(ledgerEntries.recurringEntryId, entryIds),
  )));
}

async function settleDuplicateCandidatesForRemovedEntries(
  tx: Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0],
  userId: string,
  removedEntryIds: string[],
  resolvedAt: Date,
) {
  await tx.update(availableItems).set({ status: "planned", linkedEntryId: null, updatedAt: resolvedAt })
    .where(and(eq(availableItems.userId, userId), inArray(availableItems.linkedEntryId, removedEntryIds)));
  await clearRecurringLinks(tx, userId, removedEntryIds, resolvedAt);
  const removedIds = new Set(removedEntryIds);
  const candidates = await tx
    .select()
    .from(ledgerDuplicateCandidates)
    .where(
      and(
        eq(ledgerDuplicateCandidates.userId, userId),
        eq(ledgerDuplicateCandidates.status, "pending"),
        or(
          inArray(ledgerDuplicateCandidates.existingEntryId, removedEntryIds),
          inArray(ledgerDuplicateCandidates.candidateEntryId, removedEntryIds),
        ),
      ),
    );
  for (const candidate of candidates) {
    if (
      removedIds.has(candidate.existingEntryId) &&
      !removedIds.has(candidate.candidateEntryId)
    ) {
      await tx
        .update(ledgerEntries)
        .set({
          aggregationStatus: candidate.candidateAggregationStatus,
          updatedAt: resolvedAt,
        })
        .where(
          and(
            eq(ledgerEntries.userId, userId),
            eq(ledgerEntries.id, candidate.candidateEntryId),
            eq(ledgerEntries.aggregationStatus, "review"),
          ),
        );
    }
  }
  if (candidates.length > 0) {
    await tx
      .update(ledgerDuplicateCandidates)
      .set({ status: "ignored", resolvedAt, updatedAt: resolvedAt })
      .where(inArray(ledgerDuplicateCandidates.id, candidates.map((candidate) => candidate.id)));
  }
}

async function insertTombstone(
  tx: Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0],
  userId: string,
  entry: LedgerEntry,
  reason: LedgerImportTombstone["reason"],
) {
  if (!isImportedSource(entry.source)) return;
  await tx
    .insert(ledgerImportTombstones)
    .values({
      userId,
      source: entry.source,
      sourceKey: entry.sourceKey,
      fingerprint: entry.fingerprint,
      originalEntryId: entry.id,
      title: entry.title,
      amount: entry.amount,
      date: entry.date,
      reason,
    })
    .onConflictDoNothing();
}

async function upsertReconciliationTombstone(
  tx: Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0],
  userId: string,
  source: LedgerImportSource,
  reconciliation: LedgerImportReconciliation,
  originalEntryId: string,
  reconciliationStatus: "matched" | "pending",
) {
  await tx
    .insert(ledgerImportTombstones)
    .values({
      userId,
      source,
      sourceKey: reconciliation.sourceKey,
      fingerprint: reconciliation.fingerprint,
      originalEntryId,
      title: reconciliation.title,
      amount: reconciliation.amount,
      date: reconciliation.date,
      reason: reconciliation.reason,
      reconciliationStatus,
      note: reconciliationStatus === "pending" ? "원거래 미매칭" : null,
    })
    .onConflictDoNothing();

  const [current] = await tx
    .select({ reconciliationStatus: ledgerImportTombstones.reconciliationStatus })
    .from(ledgerImportTombstones)
    .where(
      and(
        eq(ledgerImportTombstones.userId, userId),
        eq(ledgerImportTombstones.source, source),
        eq(ledgerImportTombstones.sourceKey, reconciliation.sourceKey),
      ),
    )
    .limit(1);
  const nextStatus =
    reconciliationStatus === "matched" || current?.reconciliationStatus !== "matched"
      ? reconciliationStatus
      : "matched";
  await tx
    .update(ledgerImportTombstones)
    .set({
      fingerprint: reconciliation.fingerprint,
      originalEntryId,
      title: reconciliation.title,
      amount: reconciliation.amount,
      date: reconciliation.date,
      reason: reconciliation.reason,
      reconciliationStatus: nextStatus,
      note: nextStatus === "pending" ? "원거래 미매칭" : null,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(ledgerImportTombstones.userId, userId),
        eq(ledgerImportTombstones.source, source),
        eq(ledgerImportTombstones.sourceKey, reconciliation.sourceKey),
      ),
    );
}

/** Split schedules atomically so historical amounts never change through an occurrence edit. */
export async function changeLedgerRecurringOccurrence(userId: string, rawInput: z.infer<typeof ledgerRecurringChangeSchema>) {
  const input = ledgerRecurringChangeSchema.parse(rawInput);
  return getDb().transaction(async (tx) => {
    await lockRecurringLinks(tx, userId);
    const [row] = await tx.select().from(ledgerEntries).where(and(
      eq(ledgerEntries.userId, userId), eq(ledgerEntries.id, input.entryId),
    )).for("update");
    if (!row) throw new PublicHttpError(404, "ENTRY_NOT_FOUND", "반복 항목을 찾을 수 없습니다.");
    const entry = toDomainEntry(row);
    if (entry.repeat === "none" || entry.loan || entry.installment) {
      throw new PublicHttpError(400, "INVALID_RECURRING_ENTRY", "일반 반복 항목에서 회차를 변경해주세요.");
    }
    if (getRawOccurrences([entry], input.occurrenceDate, input.occurrenceDate).length !== 1) {
      throw new PublicHttpError(409, "OCCURRENCE_CHANGED", "해당 회차가 변경되었거나 건너뛴 회차입니다. 새로고침 후 확인해주세요.");
    }
    const ledgerState = await readLedgerState(userId, { includeClassificationSuggestions: false }, tx, true);
    const lastActualDate = ledgerState.entries.filter((item) => item.repeat === "none")
      .reduce((last, item) => item.date > last ? item.date : last, input.occurrenceDate);
    const matches = getLedgerReconciliation(ledgerState.entries, input.occurrenceDate,
      input.scope === "once" ? input.occurrenceDate : lastActualDate, ledgerState.creditCards).matches
      .filter((match) => match.scheduled.sourceId === entry.id);
    const links = ledgerState.entries.filter((item) => item.recurringEntryId === entry.id);
    for (const match of matches.filter((match) => match.automatic)) {
      const actual = ledgerState.entries.find((item) => item.id === match.actual.sourceId)!;
      if (!links.some((link) => link.id === actual.id)) links.push({ ...actual,
        recurringEntryId: entry.id, recurringOccurrenceDate: getRecurringOccurrenceDate(match.scheduled), recurringDecision: "matched" });
    }
    if (input.scope === "once" && links.some((link) => link.recurringOccurrenceDate === input.occurrenceDate && link.recurringDecision === "matched")) {
      throw new PublicHttpError(409, "OCCURRENCE_SETTLED", "이미 실제 거래가 연결된 회차입니다. 원장에서 실제 거래를 수정해주세요.");
    }
    const previousDay = new Date(`${input.occurrenceDate}T12:00:00Z`);
    previousDay.setUTCDate(previousDay.getUTCDate() - 1);
    const updatedAt = new Date();
    const oldPatch = input.scope === "once"
      ? { skippedOccurrenceDates: [...new Set([...(entry.skippedOccurrenceDates ?? []), input.occurrenceDate])] }
      : { endDate: previousDay.toISOString().slice(0, 10) };
    await tx.update(ledgerEntries).set({ ...oldPatch, updatedAt }).where(and(
      eq(ledgerEntries.userId, userId), eq(ledgerEntries.id, entry.id),
    ));
    let replacement: LedgerEntry | undefined;
    if (input.action === "update") {
      const patch = input.patch!;
      const date = patch.date ?? input.occurrenceDate;
      if (date < input.occurrenceDate) throw new PublicHttpError(400, "INVALID_RECURRING_START", "변경 시작일은 선택한 회차보다 빠를 수 없습니다.");
      const paymentMethod = patch.paymentMethod ?? getEntryPaymentMethod(entry);
      const creditCardId = paymentMethod === "credit-card" ? patch.creditCardId === undefined ? entry.creditCardId : patch.creditCardId : null;
      await assertCreditCardAssignment(tx, userId, creditCardId, paymentMethod);
      replacement = {
        ...entry, ...patch, id: `ledger-${crypto.randomUUID()}`, date,
        repeat: input.scope === "once" ? "none" : entry.repeat,
        occurrenceDay: input.scope === "once" ? null : patch.occurrenceDay ?? entry.occurrenceDay,
        endDate: input.scope === "once" ? null : entry.endDate,
        skippedOccurrenceDates: input.scope === "once" ? [] : (entry.skippedOccurrenceDates ?? []).filter((day) => day >= input.occurrenceDate),
        paymentMethod, creditCardId, cardPaymentDay: creditCardId || paymentMethod !== "credit-card" ? null : patch.cardPaymentDay ?? entry.cardPaymentDay,
        settled: false, source: "manual", sourceKey: null, fingerprint: null,
        duplicateKey: null, classificationSource: "manual", classificationRuleId: null,
        classificationConfidence: 100, syncedAt: null, sourceFileName: null,
        recurringEntryId: null, recurringOccurrenceDate: null, recurringDecision: null,
      };
      if (replacement.endDate && replacement.date > replacement.endDate) throw new PublicHttpError(400, "INVALID_RECURRING_START", "변경 시작일이 반복 종료일을 넘습니다.");
      const identity = buildLedgerIdentityFromEntry(replacement);
      replacement = { ...replacement, merchantKey: identity.merchantKey, canonicalMerchant: replacement.title, duplicateKey: identity.duplicateKey };
      await tx.insert(ledgerEntries).values(toInsertEntry(userId, replacement));
    }
    // Preserve existing actual transactions, and retain compatible future links on the new series.
    const cards = await tx.select().from(creditCards).where(eq(creditCards.userId, userId));
    for (const link of links.filter((link) => input.scope === "future"
      ? link.recurringOccurrenceDate! >= input.occurrenceDate
      : link.recurringOccurrenceDate === input.occurrenceDate)) {
      const date = link.recurringOccurrenceDate!;
      const scheduled = replacement && input.scope === "future" ? getRawOccurrenceByIdentity(replacement, date, cards) : undefined;
      const [actual] = getRawOccurrences([link], link.date, link.date, cards);
      const keep = scheduled && actual && canLinkRecurringOccurrence(scheduled, actual);
      await tx.update(ledgerEntries).set({
        recurringEntryId: keep ? replacement!.id : null,
        recurringOccurrenceDate: keep ? date : null,
        recurringDecision: keep ? link.recurringDecision : null,
        updatedAt,
      }).where(and(eq(ledgerEntries.userId, userId), eq(ledgerEntries.id, link.id)));
    }
    return { id: entry.id, replacementId: replacement?.id ?? null };
  });
}

export async function saveAvailableItem(userId: string, itemId: string | null, rawInput: z.infer<typeof availableItemSchema>) {
  const input = availableItemSchema.parse(rawInput);
  return getDb().transaction(async (tx) => {
    await lockRecurringLinks(tx, userId);
    await assertAvailableCreditCardAssignments(tx, userId, [input]);
    const { id: suppliedId, ...values } = input;
    const normalized = { ...values, ...(input.creditCardId ? { cardPaymentDay: null } : {}), updatedAt: new Date() };
    if (itemId) {
      const [existing] = await tx.select().from(availableItems).where(and(eq(availableItems.userId, userId), eq(availableItems.id, itemId))).for("update");
      if (!existing) throw new PublicHttpError(404, "AVAILABLE_ITEM_NOT_FOUND", "예정 항목을 찾을 수 없습니다.");
      if (existing.status !== "planned") throw new PublicHttpError(409, "AVAILABLE_ITEM_RESOLVED", "이미 처리한 예정 항목입니다. 새로고침 후 확인해주세요.");
      const [saved] = await tx.update(availableItems).set(normalized).where(and(eq(availableItems.userId, userId), eq(availableItems.id, itemId))).returning();
      return saved;
    }
    if (suppliedId) {
      const [existing] = await tx.select({ id: availableItems.id }).from(availableItems).where(and(eq(availableItems.userId, userId), eq(availableItems.id, suppliedId))).limit(1);
      if (existing) throw new PublicHttpError(409, "AVAILABLE_ITEM_EXISTS", "이미 저장한 예정 항목입니다. 새로고침 후 확인해주세요.");
    }
    const [last] = await tx.select({ position: availableItems.position }).from(availableItems).where(eq(availableItems.userId, userId)).orderBy(desc(availableItems.position)).limit(1);
    const [saved] = await tx.insert(availableItems).values({ ...normalized, id: suppliedId ?? `available-${crypto.randomUUID()}`, userId, status: "planned", position: (last?.position ?? -1) + 1 }).returning();
    return saved;
  });
}

export async function resolveAvailableItem(userId: string, itemId: string, rawInput: z.infer<typeof availableItemResolutionSchema>) {
  const input = availableItemResolutionSchema.parse(rawInput);
  return getDb().transaction(async (tx) => {
    await lockRecurringLinks(tx, userId);
    const [item] = await tx.select().from(availableItems).where(and(eq(availableItems.userId, userId), eq(availableItems.id, itemId))).for("update");
    if (!item) throw new PublicHttpError(404, "AVAILABLE_ITEM_NOT_FOUND", "예정 항목을 찾을 수 없습니다.");
    if (item.status !== "planned") throw new PublicHttpError(409, "AVAILABLE_ITEM_RESOLVED", "이미 연결하거나 취소한 예정입니다. 새로고침 후 확인해주세요.");
    let entry: LedgerEntry | undefined;
    if (input.action === "link") {
      const [row] = await tx.select().from(ledgerEntries).where(and(eq(ledgerEntries.userId, userId), eq(ledgerEntries.id, input.entryId))).for("update");
      if (!row) throw new PublicHttpError(404, "ENTRY_NOT_FOUND", "연결할 실제 거래를 찾을 수 없습니다.");
      entry = toDomainEntry(row);
      if (!canLinkAvailableEntry(entry, item.kind)) {
        throw new PublicHttpError(400, "INVALID_AVAILABLE_LINK", "같은 수입·지출 구분의 정산 완료·집계 포함 거래를 연결해주세요.");
      }
      const [existing] = await tx.select({ id: availableItems.id }).from(availableItems).where(and(eq(availableItems.userId, userId), eq(availableItems.linkedEntryId, entry.id))).limit(1);
      if (existing) throw new PublicHttpError(409, "AVAILABLE_LINK_EXISTS", "이 실제 거래에는 이미 연결된 예정이 있습니다.");
    } else if (input.action === "convert") {
      entry = {
        id: `ledger-${crypto.randomUUID()}`, title: item.name, amount: input.amount,
        kind: item.kind === "income" ? "income" : "expense", cadence: "variable",
        category: input.category, date: input.date, repeat: "none", account: input.account,
        memo: item.memo, settled: true, paymentMethod: normalizePaymentMethod(item.paymentMethod) ?? "cash",
        cardPaymentDay: item.cardPaymentDay, creditCardId: item.creditCardId,
        aggregationStatus: "included", source: "manual", classificationSource: "manual",
      };
      await assertCreditCardAssignment(tx, userId, entry.creditCardId, entry.paymentMethod);
      const identity = buildLedgerIdentityFromEntry(entry);
      entry = { ...entry, merchantKey: identity.merchantKey, canonicalMerchant: entry.title, duplicateKey: identity.duplicateKey };
      await tx.insert(ledgerEntries).values(toInsertEntry(userId, entry));
    }
    const [saved] = await tx.update(availableItems).set({
      status: input.action === "cancel" ? "cancelled" : "linked", linkedEntryId: entry?.id ?? null, updatedAt: new Date(),
    }).where(and(eq(availableItems.userId, userId), eq(availableItems.id, itemId))).returning();
    return { item: saved, entry };
  });
}

export async function searchLedgerEntries(userId: string, rawInput: z.input<typeof ledgerSearchSchema>) {
  const input = ledgerSearchSchema.parse(rawInput);
  const escaped = input.query.replace(/[\\%_]/g, "\\$&");
  const where = and(
    eq(ledgerEntries.userId, userId),
    input.query ? or(ilike(ledgerEntries.title, `%${escaped}%`), ilike(ledgerEntries.account, `%${escaped}%`), ilike(ledgerEntries.memo, `%${escaped}%`)) : undefined,
    input.kind === "all" ? undefined : eq(ledgerEntries.kind, input.kind),
    input.category === "all" ? undefined : eq(ledgerEntries.category, input.category),
    input.aggregation === "all" ? undefined : sql`coalesce(${ledgerEntries.aggregationStatus}, 'included') = ${input.aggregation}`,
  );
  const db = getDb();
  const pageSize = 100;
  const [rows, [count]] = await Promise.all([
    db.select().from(ledgerEntries).where(where).orderBy(desc(ledgerEntries.date), asc(ledgerEntries.id)).limit(pageSize).offset((input.page - 1) * pageSize),
    db.select({ count: sql<number>`count(*)::int` }).from(ledgerEntries).where(where),
  ]);
  return { entries: rows.map(toDomainEntry), total: count.count, page: input.page, pageSize };
}

export async function deleteAvailableItem(userId: string, itemId: string) {
  return getDb().transaction(async (tx) => {
    await lockRecurringLinks(tx, userId);
    const [deleted] = await tx.delete(availableItems).where(and(eq(availableItems.userId, userId), eq(availableItems.id, itemId))).returning({ id: availableItems.id });
    if (!deleted) throw new PublicHttpError(404, "AVAILABLE_ITEM_NOT_FOUND", "예정 항목을 찾을 수 없습니다.");
    return deleted;
  });
}

function canLinkAvailableEntry(entry: LedgerEntry, kind: string | null | undefined) {
  return entry.repeat === "none" && !entry.loan && entry.kind === kind && getEntryAggregationStatus(entry) === "included" && entry.settled;
}

async function clearInvalidAvailableLinks(tx: Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0], userId: string, entries: LedgerEntry[], now: Date) {
  if (!entries.length) return;
  const entriesById = new Map(entries.map((entry) => [entry.id, entry]));
  const linked = await tx.select({ id: availableItems.id, kind: availableItems.kind, linkedEntryId: availableItems.linkedEntryId }).from(availableItems)
    .where(and(eq(availableItems.userId, userId), inArray(availableItems.linkedEntryId, [...entriesById.keys()]))).for("update");
  const invalidIds = linked.filter((item) => {
    const entry = item.linkedEntryId ? entriesById.get(item.linkedEntryId) : undefined;
    return entry && !canLinkAvailableEntry(entry, item.kind);
  }).map((item) => item.id);
  if (invalidIds.length) await tx.update(availableItems).set({ status: "planned", linkedEntryId: null, updatedAt: now })
    .where(and(eq(availableItems.userId, userId), inArray(availableItems.id, invalidIds)));
}

export async function getLedgerEntry(userId: string, entryId: string) {
  const [entry] = await getDb().select().from(ledgerEntries)
    .where(and(eq(ledgerEntries.userId, userId), eq(ledgerEntries.id, entryId))).limit(1);
  return entry ? toDomainEntry(entry) : undefined;
}
