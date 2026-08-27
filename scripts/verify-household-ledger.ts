import path from "node:path";

import { eq, sql } from "drizzle-orm";

import { getDb, getPool } from "../src/db/client";
import { availableItems, cardSyncs, ledgerEntries, ledgerSettings, users } from "../src/db/schema";
import {
  buildLedgerAnalytics,
  getAccountingMonthKey,
  type LedgerEntry,
  type LedgerState,
} from "../src/modules/ledger/domain";
import { parseOptionalJson, readCliOption, readLegacyLedger } from "./legacy-ledger";

const source = path.resolve(
  readCliOption("source", path.resolve(process.cwd(), "../household-ledger/data/ledger.sqlite"))!,
);
const email = (
  readCliOption("email") ??
  process.env.ALLOWED_GOOGLE_EMAIL ??
  process.env.AUTH_DEV_EMAIL
)?.toLowerCase();
if (!email) throw new Error("Pass --email or configure ALLOWED_GOOGLE_EMAIL/AUTH_DEV_EMAIL.");

const legacy = readLegacyLedger(source);
const [user] = await getDb().select().from(users).where(sql`lower(${users.email}) = ${email}`).limit(1);
if (!user) throw new Error("Migration user does not exist.");

const [targetEntries, targetSettings, targetSyncs, targetAvailable] = await Promise.all([
  getDb().select().from(ledgerEntries).where(eq(ledgerEntries.userId, user.id)),
  getDb().select().from(ledgerSettings).where(eq(ledgerSettings.userId, user.id)),
  getDb().select().from(cardSyncs).where(eq(cardSyncs.userId, user.id)),
  getDb().select().from(availableItems).where(eq(availableItems.userId, user.id)),
]);

const legacySettings = Object.fromEntries(legacy.settings.map((setting) => [setting.key, setting.value]));
const postgresSettings = Object.fromEntries(targetSettings.map((setting) => [setting.key, setting.value]));
const sourceState = toState(
  legacy.entries.map((row) => ({
    id: String(row.id),
    title: String(row.title),
    amount: Number(row.amount),
    kind: String(row.kind),
    cadence: String(row.cadence),
    category: String(row.category),
    date: String(row.date),
    repeat: String(row.repeat),
    occurrenceDay: row.occurrence_day == null ? null : Number(row.occurrence_day),
    endDate: row.end_date == null ? null : String(row.end_date),
    account: String(row.account),
    memo: row.memo == null ? null : String(row.memo),
    settled: Boolean(row.settled),
    paymentMethod: row.payment_method == null ? null : String(row.payment_method),
    aggregationStatus: row.aggregation_status == null ? null : String(row.aggregation_status),
    source: row.source == null ? null : String(row.source),
    installment: parseOptionalJson(row.installment_json),
    loan: parseOptionalJson(row.loan_json),
  })) as LedgerEntry[],
  legacySettings,
);
const targetState = toState(targetEntries as unknown as LedgerEntry[], postgresSettings);

const monthKeys = collectMonthKeys(sourceState.entries);
const aggregateMatches = monthKeys.every((month) => {
  const sourceAnalytics = buildLedgerAnalytics(sourceState, month);
  const targetAnalytics = buildLedgerAnalytics(targetState, month);
  return (
    sourceAnalytics.monthlyIncome === targetAnalytics.monthlyIncome &&
    sourceAnalytics.monthlyExpense === targetAnalytics.monthlyExpense &&
    sourceAnalytics.monthlyCashFlow === targetAnalytics.monthlyCashFlow
  );
});

const checks = {
  entries: legacy.entries.length === targetEntries.length,
  settings: stableJson(legacySettings) === stableJson(postgresSettings),
  cardSyncs: legacy.cardSyncs.length === targetSyncs.length,
  availableItems: legacy.availableItems.length === targetAvailable.length,
  monthlyAggregates: aggregateMatches,
};
const passed = Object.values(checks).every(Boolean);
console.log(
  JSON.stringify({
    source: path.basename(source),
    passed,
    checks,
    comparedMonths: monthKeys.length,
    counts: {
      entries: targetEntries.length,
      settings: targetSettings.length,
      cardSyncs: targetSyncs.length,
      availableItems: targetAvailable.length,
    },
  }),
);
if (!passed) process.exitCode = 1;
await getPool().end();

function toState(entries: LedgerEntry[], settings: Record<string, unknown>): LedgerState {
  return {
    entries,
    creditCards: [],
    cashReserve: typeof settings.cashReserve === "number" ? settings.cashReserve : 0,
    budgets: (settings.budgets ?? {}) as LedgerState["budgets"],
    budgetExcludedCategories: (settings.budgetExcludedCategories ?? []) as LedgerState["budgetExcludedCategories"],
    classificationRules: (settings.classificationRules ?? []) as LedgerState["classificationRules"],
    cardSyncs: [],
    merchantAliases: [],
    duplicateCandidates: [],
    importTombstones: [],
    classificationSuggestions: [],
  };
}

function collectMonthKeys(entries: LedgerEntry[]) {
  if (entries.length === 0) return [getAccountingMonthKey()];
  const starts = entries.map((entry) => getAccountingMonthKey(entry.date)).sort();
  const end = getAccountingMonthKey();
  let month = starts[0];
  const months: string[] = [];
  while (month <= end) {
    months.push(month);
    const [year, monthNumber] = month.split("-").map(Number);
    const next = new Date(year, monthNumber, 1);
    month = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`;
  }
  return months;
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}
