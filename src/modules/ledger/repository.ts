import "server-only";

import { and, asc, desc, eq } from "drizzle-orm";

import { getDb } from "@/db/client";
import { availableItems, cardSyncs, ledgerEntries, ledgerSettings } from "@/db/schema";
import {
  DEFAULT_BUDGETS,
  type Category,
  type EntryAggregationStatus,
  type EntryCadence,
  type EntryKind,
  type EntryPaymentMethod,
  type EntryRepeat,
  type EntrySource,
  type LedgerEntry,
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
    classificationRules: Array.isArray(settings.classificationRules)
      ? (settings.classificationRules as Array<Record<string, unknown>>)
      : [],
    cardSyncs: syncRows,
  };
}

export async function createLedgerEntry(userId: string, input: LedgerEntry) {
  const [entry] = await getDb()
    .insert(ledgerEntries)
    .values({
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
      syncedAt: input.syncedAt,
      installment: input.installment as Record<string, unknown> | null | undefined,
      loan: input.loan as Record<string, unknown> | null | undefined,
    })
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

export async function saveLedgerSettings(
  userId: string,
  input: {
    cashReserve: number;
    budgets: Record<Category, number>;
    budgetExcludedCategories: Category[];
    classificationRules: Array<Record<string, unknown>>;
  },
) {
  for (const [key, value] of Object.entries(input)) {
    await getDb()
      .insert(ledgerSettings)
      .values({ userId, key, value })
      .onConflictDoUpdate({
        target: [ledgerSettings.userId, ledgerSettings.key],
        set: { value, updatedAt: new Date() },
      });
  }
  return readLedgerState(userId);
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

function objectValue(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
