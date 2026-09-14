import { z } from "zod";

import { dateKeySchema } from "@/lib/validation";
import { CREDIT_CARD_CATALOG } from "@/modules/ledger/credit-card-catalog";
import {
  CATEGORIES,
  CLASSIFICATION_RULE_KINDS,
  CLASSIFICATION_RULE_TARGETS,
  PAYMENT_METHODS,
} from "@/modules/ledger/domain";

export const classificationRuleSchema = z.object({
  id: z.string().trim().min(1).max(200),
  keyword: z.string().trim().min(1).max(200),
  target: z.enum(CLASSIFICATION_RULE_TARGETS),
  kind: z.enum(CLASSIFICATION_RULE_KINDS),
  category: z.enum(CATEGORIES),
  aggregationStatus: z.enum(["included", "excluded", "review"]),
  paymentMethod: z.enum(PAYMENT_METHODS).optional(),
  priority: z.number().int().min(-10_000).max(10_000).optional(),
  createdAt: z.iso.datetime(),
});

export const merchantAliasSchema = z.object({
  id: z.string().trim().min(1).max(200),
  alias: z.string().trim().min(1).max(200),
  canonical: z.string().trim().min(1).max(200),
  priority: z.number().int().min(-10_000).max(10_000),
  createdAt: z.iso.datetime(),
});

export const creditCardSchema = z.object({
  name: z.string().trim().min(1).max(100),
  catalogCardId: z.enum(CREDIT_CARD_CATALOG.map((card) => card.id)).optional().nullable(),
  statementClosingDay: z.number().int().min(1).max(31),
  paymentDay: z.number().int().min(1).max(31),
  monthlyTargetAmount: z.number().int().nonnegative().max(2_147_483_647).optional().nullable(),
});

// Only persist the masked identifier that the Hyundai statement actually supplies.
export const hyundaiCardImportAccountSchema = z.string().max(200)
  .regex(/^현대카드 [0-9*]{4}(?:-[0-9*]{4}){3}$/)
  .refine((value) => value.includes("*") && /[0-9]/.test(value), "마스킹된 현대카드 식별값을 선택해주세요.");

export const creditCardImportLinkSchema = z.object({
  account: hyundaiCardImportAccountSchema,
  creditCardId: z.string().uuid().nullable(),
});

export const ledgerEntrySchema = z.object({
  id: z.string().trim().min(1).max(200).optional(),
  title: z.string().trim().min(1).max(200),
  amount: z.number().int().nonnegative().max(2_147_483_647),
  kind: z.enum(["income", "expense"]),
  cadence: z.enum(["fixed", "variable"]),
  category: z.enum(CATEGORIES),
  date: dateKeySchema,
  repeat: z.enum(["none", "monthly", "daily"]).default("none"),
  occurrenceDay: z.number().int().min(1).max(31).optional().nullable(),
  endDate: dateKeySchema.optional().nullable(),
  account: z.string().trim().min(1).max(200),
  memo: z.string().trim().max(2_000).optional().nullable(),
  settled: z.boolean().default(false),
  paymentMethod: z.enum(PAYMENT_METHODS).optional().nullable(),
  cardPaymentDay: z.number().int().min(1).max(31).optional().nullable(),
  creditCardId: z.string().uuid().optional().nullable(),
  aggregationStatus: z.enum(["included", "excluded", "review"]).default("included"),
  source: z.enum(["manual", "hyundai-card", "kb-bank"]).default("manual"),
  sourceKey: z.string().max(500).optional().nullable(),
  sourceFileName: z.string().max(500).optional().nullable(),
  installment: z
    .object({ totalAmount: z.number().int().positive(), totalMonths: z.number().int().min(2) })
    .optional()
    .nullable(),
  loan: z
    .object({
      loanKind: z.enum(["amortized", "credit-line"]).optional(),
      principalAmount: z.number().int().nonnegative(),
      annualInterestRate: z.number().nonnegative(),
      totalPaymentMonths: z.number().int().positive().optional(),
      monthlyPaymentAmount: z.number().int().nonnegative(),
      paymentDay: z.number().int().min(1).max(31).optional(),
      paidPaymentCount: z.number().int().nonnegative().optional(),
      paidPrincipalAmount: z.number().int().nonnegative().optional(),
    })
    .optional()
    .nullable(),
});

export const ledgerSettingsSchema = z.object({
  cashReserve: z.number().int().nonnegative(),
  budgets: z.record(z.enum(CATEGORIES), z.number().int().nonnegative()),
  budgetExcludedCategories: z.array(z.enum(CATEGORIES)),
  classificationRules: z.array(classificationRuleSchema).max(500),
  merchantAliases: z.array(merchantAliasSchema).max(500).default([]),
});

export const ledgerCashReserveSchema = ledgerSettingsSchema.pick({ cashReserve: true });
export const ledgerSettingsUpdateSchema = ledgerSettingsSchema.extend({
  cashReserve: ledgerSettingsSchema.shape.cashReserve.optional(),
});

export const ledgerClassificationPreviewSchema = z.object({
  includeLegacy: z.boolean().default(false),
});

export const ledgerClassificationApplySchema = z.object({
  previewToken: z.string().regex(/^[a-f0-9]{64}$/),
  includeLegacy: z.boolean().default(false),
});

export const ledgerDuplicateResolveSchema = z.object({
  action: z.enum(["keep", "ignore"]),
});

export const ledgerRecurringLinkSchema = z.object({
  actualEntryId: z.string().trim().min(1).max(200),
  recurringEntryId: z.string().trim().min(1).max(200),
  occurrenceDate: dateKeySchema,
  decision: z.enum(["matched", "separate", "clear"]),
});

export const ledgerBulkUpdateSchema = z.object({
  ids: z.array(z.string().trim().min(1).max(200)).min(1).max(500),
  patch: z.object({
    category: z.enum(CATEGORIES).optional(),
    aggregationStatus: z.enum(["included", "excluded", "review"]).optional(),
    paymentMethod: z.enum(PAYMENT_METHODS).optional().nullable(),
    creditCardId: z.string().uuid().optional().nullable(),
  }).refine((value) => Object.values(value).some((item) => item !== undefined), "변경할 값을 선택해주세요.")
    .refine((value) => value.creditCardId === undefined || value.paymentMethod === "credit-card", "카드를 연결하거나 해제하려면 신용카드 결제수단을 선택해주세요."),
});

export const availableItemSchema = z.object({
  id: z.string().trim().min(1).max(200).optional(),
  date: dateKeySchema.optional().nullable(),
  name: z.string().trim().min(1).max(100),
  amount: z.number().int().nonnegative(),
  kind: z.enum(["income", "expense"]),
  paymentMethod: z.enum(["cash", "bank-account", "credit-card"]),
  cardPaymentDay: z.number().int().min(1).max(31).optional().nullable(),
  creditCardId: z.string().uuid().optional().nullable(),
  memo: z.string().trim().max(200).optional().nullable(),
});
