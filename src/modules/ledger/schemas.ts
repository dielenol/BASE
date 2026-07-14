import { z } from "zod";

import { dateKeySchema } from "@/lib/validation";
import { CATEGORIES } from "@/modules/ledger/domain";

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
  paymentMethod: z.enum(["cash", "bank-account", "credit-card"]).optional().nullable(),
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
  classificationRules: z.array(z.record(z.string(), z.unknown())).max(500),
});

export const availableItemSchema = z.object({
  id: z.string().trim().min(1).max(200).optional(),
  date: dateKeySchema.optional().nullable(),
  name: z.string().trim().min(1).max(100),
  amount: z.number().int().nonnegative(),
  kind: z.enum(["income", "expense"]),
  paymentMethod: z.enum(["cash", "bank-account", "credit-card"]),
  memo: z.string().trim().max(200).optional().nullable(),
});
