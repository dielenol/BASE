import { z } from "zod";

import { PublicHttpError } from "@/lib/errors";
import { dateKeySchema } from "@/lib/validation";
import { CATEGORIES, PAYMENT_METHODS } from "@/modules/ledger/domain";
import { getRollingYearEnd, getScenarioEntries } from "@/modules/ledger/scenarios";
import { availableItemSchema, cashflowExclusionKeysSchema, classificationRuleSchema, ledgerEntrySchema, merchantAliasSchema, monthlyLedgerBudgetSchema } from "@/modules/ledger/schemas";
import type { ExpenseScenario, ScenarioBaseline } from "@/modules/ledger/scenario-types";

const idSchema = z.string().trim().min(1).max(200);
const moneySchema = z.number().int().nonnegative().max(2_147_483_647);
export const scenarioSchema = z.object({
  id: idSchema.refine((value) => value !== "baseline", "기준선 ID는 대안에 사용할 수 없습니다."),
  name: z.string().trim().min(1).max(60),
  overrides: z.array(z.object({
    entryId: idSchema,
    amount: moneySchema.nullable(),
    effectiveDate: dateKeySchema,
  }).strict()).max(100).refine((rows) => new Set(rows.map((row) => row.entryId)).size === rows.length, "같은 고정비를 중복 변경할 수 없습니다."),
}).strict();

export const scenarioListSchema = z.array(scenarioSchema).max(2)
  .refine((rows) => new Set(rows.map((row) => row.id)).size === rows.length, "대안 ID가 중복되었습니다.");

export const scenarioSaveSchema = z.object({
  expectedRevision: z.number().int().positive().max(2_147_483_646).nullable(),
  expectedRevisionToken: z.uuid().nullable(),
  expectedBaselineToken: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  scenarios: scenarioListSchema,
  refreshBaseline: z.boolean().optional(),
}).strict().refine((input) => (input.expectedRevision === null) === (input.expectedRevisionToken === null), "비교 버전과 확인 토큰이 일치하지 않습니다.");
export type ScenarioSaveInput = z.infer<typeof scenarioSaveSchema>;

// Backups may only restore computationally valid snapshots. Ancillary import
// records remain JSON because they never participate in scenario arithmetic.
const snapshotEntrySchema = ledgerEntrySchema.extend({
  id: idSchema,
  repeat: ledgerEntrySchema.shape.repeat.removeDefault(),
  settled: ledgerEntrySchema.shape.settled.removeDefault(),
  source: ledgerEntrySchema.shape.source.removeDefault().nullable().optional(),
  aggregationStatus: ledgerEntrySchema.shape.aggregationStatus.removeDefault().nullable().optional(),
  syncedAt: z.iso.datetime().optional().nullable(),
  fingerprint: z.string().optional().nullable(),
  duplicateKey: z.string().optional().nullable(),
  merchantKey: z.string().optional().nullable(),
  canonicalMerchant: z.string().optional().nullable(),
  classificationSource: z.enum(["parser", "rule", "manual", "legacy"]).optional().nullable(),
  classificationRuleId: z.string().optional().nullable(),
  classificationConfidence: z.number().finite().optional().nullable(),
  recurringEntryId: idSchema.optional().nullable(),
  recurringOccurrenceDate: dateKeySchema.optional().nullable(),
  recurringDecision: z.enum(["matched", "separate"]).optional().nullable(),
  skippedOccurrenceDates: z.array(dateKeySchema).optional(),
});
const jsonRecords = z.array(z.record(z.string(), z.json()));
export const scenarioBaselineSchema = z.object({
  version: z.literal(1),
  capturedAt: z.iso.datetime(),
  startDate: dateKeySchema,
  endDate: dateKeySchema,
  openingBalance: z.number().int(),
  state: z.object({
    entries: z.array(snapshotEntrySchema).refine((rows) => new Set(rows.map((row) => row.id)).size === rows.length, "기준선 항목 ID가 중복되었습니다."),
    creditCards: z.array(z.object({
      id: idSchema, name: z.string(), catalogCardId: z.string().optional().nullable(),
      importAccounts: z.array(z.string()).optional(), monthlyTargetAmount: moneySchema.optional().nullable(),
      statementClosingDay: z.number().int().min(1).max(31), paymentDay: z.number().int().min(1).max(31),
    })).refine((rows) => new Set(rows.map((row) => row.id)).size === rows.length, "기준선 카드 ID가 중복되었습니다."),
    budgets: z.record(z.enum(CATEGORIES), z.number().int().nonnegative()),
    budgetExcludedCategories: z.array(z.enum(CATEGORIES)),
    monthlyBudgets: z.record(z.string(), monthlyLedgerBudgetSchema).optional(),
    cashReserve: z.number().int().nonnegative(),
    // Absent on snapshots captured before exclusions existed.
    cashflowExclusions: cashflowExclusionKeysSchema.optional(),
    cardSyncs: jsonRecords,
    classificationRules: z.array(classificationRuleSchema),
    merchantAliases: z.array(merchantAliasSchema),
    duplicateCandidates: jsonRecords,
    importTombstones: jsonRecords,
    classificationSuggestions: z.array(z.object({
      merchantKey: z.string(), merchantName: z.string(), category: z.enum(CATEGORIES),
      aggregationStatus: z.enum(["included", "excluded", "review"]), paymentMethod: z.enum(PAYMENT_METHODS), sampleCount: z.number().int().nonnegative(),
    })),
  }),
  items: z.array(availableItemSchema.extend({
    id: idSchema, date: dateKeySchema, status: z.enum(["planned", "linked", "cancelled"]), linkedEntryId: idSchema.optional().nullable(),
  })).refine((rows) => new Set(rows.map((row) => row.id)).size === rows.length, "기준선 예정 항목 ID가 중복되었습니다."),
}).refine((baseline) => {
  return dateKeySchema.safeParse(baseline.startDate).success && baseline.endDate === getRollingYearEnd(baseline.startDate);
}, "기준선 기간은 시작일부터 정확히 12개월이어야 합니다.")
  .refine((baseline) => baseline.openingBalance === baseline.state.cashReserve, "기준선의 시작 잔액이 일치하지 않습니다.");

/** Throws a public 400 for an invalid assumption against the frozen snapshot. */
export function validateScenarioOverrides(baseline: ScenarioBaseline, scenarios: ExpenseScenario[]) {
  const eligibleIds = new Set(getScenarioEntries(baseline).map((entry) => entry.id));
  const invalidEntryIds = new Set<string>();
  for (const scenario of scenarios) {
    for (const override of scenario.overrides) {
      if (!eligibleIds.has(override.entryId) || override.effectiveDate < baseline.startDate || override.effectiveDate > baseline.endDate) {
        invalidEntryIds.add(override.entryId);
      }
    }
  }
  if (invalidEntryIds.size) {
    throw new PublicHttpError(400, "INVALID_SCENARIO_OVERRIDE", "기준선의 고정비와 비교 기간 안에서 변경할 값을 선택해주세요.", { entryIds: [...invalidEntryIds] });
  }
}
