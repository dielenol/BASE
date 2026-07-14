import "server-only";

import { and, asc, desc, eq, inArray } from "drizzle-orm";

import { getDb } from "@/db/client";
import { availableItems, cardSyncs, ledgerEntries, ledgerSettings } from "@/db/schema";
import {
  DEFAULT_BUDGETS,
  applyClassificationRulesToEntry,
  type Category,
  type CardSyncRecord,
  type ClassificationRule,
  type EntryAggregationStatus,
  type EntryCadence,
  type EntryKind,
  type EntryPaymentMethod,
  type EntryRepeat,
  type EntrySource,
  type LedgerEntry,
  normalizeClassificationRules,
} from "@/modules/ledger/domain";

export async function readLedgerState(userId: string) {
  const [entryRows, settingRows, syncRows] = await Promise.all([
    getDb().select().from(ledgerEntries).where(eq(ledgerEntries.userId, userId)).orderBy(desc(ledgerEntries.date)),
    getDb().select().from(ledgerSettings).where(eq(ledgerSettings.userId, userId)),
    getDb().select().from(cardSyncs).where(eq(cardSyncs.userId, userId)).orderBy(desc(cardSyncs.syncedAt)),
  ]);
  const settings = Object.fromEntries(settingRows.map((row) => [row.key, row.value]));
  return {
    entries: entryRows.map(toDomainEntry),
    cashReserve: typeof settings.cashReserve === "number" ? settings.cashReserve : 0,
    budgets: { ...DEFAULT_BUDGETS, ...objectValue(settings.budgets) } as Record<Category, number>,
    budgetExcludedCategories: Array.isArray(settings.budgetExcludedCategories)
      ? (settings.budgetExcludedCategories as Category[])
      : [],
    classificationRules: normalizeClassificationRules(settings.classificationRules),
    cardSyncs: syncRows.map((row) => ({
      ...row,
      source: row.source as CardSyncRecord["source"],
    })),
  };
}

export async function createLedgerEntry(userId: string, input: LedgerEntry) {
  const [entry] = await getDb()
    .insert(ledgerEntries)
    .values(toInsertEntry(userId, input))
    .returning();
  return toDomainEntry(entry);
}

export async function updateLedgerEntry(userId: string, entryId: string, input: Partial<LedgerEntry>) {
  const patch = toStorageEntry(input);
  const [entry] = await getDb()
    .update(ledgerEntries)
    .set({ ...patch, updatedAt: new Date() })
    .where(and(eq(ledgerEntries.userId, userId), eq(ledgerEntries.id, entryId)))
    .returning();
  return entry ? toDomainEntry(entry) : null;
}

export async function deleteLedgerEntry(userId: string, entryId: string) {
  const [entry] = await getDb()
    .delete(ledgerEntries)
    .where(and(eq(ledgerEntries.userId, userId), eq(ledgerEntries.id, entryId)))
    .returning({ id: ledgerEntries.id });
  return entry;
}

export async function updateLedgerEntriesBulk(
  userId: string,
  entryIds: string[],
  patch: Pick<Partial<LedgerEntry>, "category" | "aggregationStatus" | "paymentMethod">,
) {
  const uniqueIds = [...new Set(entryIds)];
  return getDb().transaction(async (tx) => {
    const updated = await tx
      .update(ledgerEntries)
      .set({ ...toStorageEntry(patch), updatedAt: new Date() })
      .where(and(eq(ledgerEntries.userId, userId), inArray(ledgerEntries.id, uniqueIds)))
      .returning({ id: ledgerEntries.id });
    return updated.map((entry) => entry.id);
  });
}

export async function saveLedgerSettings(
  userId: string,
  input: {
    cashReserve: number;
    budgets: Record<Category, number>;
    budgetExcludedCategories: Category[];
    classificationRules: ClassificationRule[];
  },
) {
  await getDb().transaction(async (tx) => {
    for (const [key, value] of Object.entries(input)) {
      await tx
        .insert(ledgerSettings)
        .values({ userId, key, value })
        .onConflictDoUpdate({
          target: [ledgerSettings.userId, ledgerSettings.key],
          set: { value, updatedAt: new Date() },
        });
    }
  });
  return readLedgerState(userId);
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

export async function commitLedgerImport(
  userId: string,
  source: Exclude<EntrySource, "manual">,
  input: {
    fileName: string;
    statementName: string;
    latestApprovedDate?: string;
    entries: LedgerEntry[];
  },
) {
  return getDb().transaction(async (tx) => {
    const [settingsRow] = await tx
      .select({ value: ledgerSettings.value })
      .from(ledgerSettings)
      .where(
        and(
          eq(ledgerSettings.userId, userId),
          eq(ledgerSettings.key, "classificationRules"),
        ),
      );
    const rules = normalizeClassificationRules(settingsRow?.value);
    const syncedAt = new Date();
    let importedCount = 0;
    let skippedCount = 0;

    for (const entry of input.entries) {
      const classified = applyClassificationRulesToEntry(
        {
          ...entry,
          source,
          sourceFileName: input.fileName,
          syncedAt,
        },
        rules,
      );
      const [inserted] = await tx
        .insert(ledgerEntries)
        .values(toInsertEntry(userId, classified))
        .onConflictDoNothing()
        .returning({ id: ledgerEntries.id });

      if (inserted) importedCount += 1;
      else skippedCount += 1;
    }

    const syncRecord = {
      id: `sync-${crypto.randomUUID()}`,
      source,
      syncedAt,
      fileName: input.fileName,
      statementName: input.statementName,
      importedCount,
      skippedCount,
      latestApprovedDate: input.latestApprovedDate,
    } satisfies CardSyncRecord;

    await tx.insert(cardSyncs).values({ userId, ...syncRecord });
    return syncRecord;
  });
}

export function readAvailableItems(userId: string) {
  return getDb()
    .select()
    .from(availableItems)
    .where(eq(availableItems.userId, userId))
    .orderBy(asc(availableItems.position));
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
    memo?: string | null;
  }>,
) {
  await getDb().transaction(async (tx) => {
    await tx.delete(availableItems).where(eq(availableItems.userId, userId));
    if (items.length > 0) {
      await tx.insert(availableItems).values(
        items.map((item, position) => ({
          id: item.id ?? `available-${crypto.randomUUID()}`,
          userId,
          ...item,
          position,
        })),
      );
    }
  });
  return readAvailableItems(userId);
}

function toDomainEntry(row: typeof ledgerEntries.$inferSelect): LedgerEntry {
  return {
    ...row,
    kind: row.kind as EntryKind,
    cadence: row.cadence as EntryCadence,
    category: row.category as Category,
    repeat: row.repeat as EntryRepeat,
    paymentMethod: row.paymentMethod as EntryPaymentMethod | null,
    aggregationStatus: row.aggregationStatus as EntryAggregationStatus | null,
    source: row.source as EntrySource | null,
    installment: row.installment as LedgerEntry["installment"],
    loan: row.loan as LedgerEntry["loan"],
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
    ...(input.occurrenceDay !== undefined ? { occurrenceDay: input.occurrenceDay } : {}),
    ...(input.endDate !== undefined ? { endDate: input.endDate } : {}),
    ...(input.account !== undefined ? { account: input.account } : {}),
    ...(input.memo !== undefined ? { memo: input.memo } : {}),
    ...(input.settled !== undefined ? { settled: input.settled } : {}),
    ...(input.paymentMethod !== undefined ? { paymentMethod: input.paymentMethod } : {}),
    ...(input.aggregationStatus !== undefined ? { aggregationStatus: input.aggregationStatus } : {}),
    ...(input.source !== undefined ? { source: input.source } : {}),
    ...(input.sourceKey !== undefined ? { sourceKey: input.sourceKey } : {}),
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
    occurrenceDay: input.occurrenceDay,
    endDate: input.endDate,
    account: input.account,
    memo: input.memo,
    settled: input.settled,
    paymentMethod: input.paymentMethod,
    aggregationStatus: input.aggregationStatus,
    source: input.source,
    sourceKey: input.sourceKey,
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

function objectValue(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
