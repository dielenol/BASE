import { describe, expect, it } from "vitest";

import {
  applyClassificationRulesToEntries,
  applyClassificationRulesToEntry,
  applyMerchantAliasesToEntry,
  buildClassificationSuggestions,
  buildLedgerAnalytics,
  buildLedgerSourceFreshness,
  buildLoanSummary,
  createClassificationRuleId,
  createEntryId,
  EMPTY_LEDGER_STATE,
  entryMatchesClassificationRule,
  formatCurrency,
  getAccountingMonthKey,
  getEntryAggregationStatus,
  getEntryCardPaymentDay,
  getEntryPaymentMethod,
  getInstallmentProgress,
  getLoanMonthlyPayment,
  getOccurrences,
  monthLabel,
  monthPeriodLabel,
  normalizeAggregationStatus,
  normalizeCardPaymentDay,
  normalizeClassificationRules,
  normalizeMerchantAliases,
  normalizeMerchantKey,
  normalizePaymentMethod,
  toMonthKey,
  type LedgerEntry,
} from "@/modules/ledger/domain";

const expense: LedgerEntry = {
  id: "expense",
  title: "고정 지출",
  amount: 100_000,
  kind: "expense",
  cadence: "fixed",
  category: "공용 고정지출",
  date: "2026-01-31",
  repeat: "monthly",
  occurrenceDay: 31,
  account: "계좌",
  settled: false,
  aggregationStatus: "included",
};

describe("ledger domain", () => {
  it("normalizes display helpers and imported payment metadata", () => {
    expect(formatCurrency(1_234.6)).toContain("1,235");
    expect(normalizePaymentMethod("credit-card")).toBe("credit-card");
    expect(normalizePaymentMethod("wire")).toBeUndefined();
    expect(normalizePaymentMethod(null)).toBeUndefined();
    expect(normalizeCardPaymentDay(14)).toBe(14);
    expect(normalizeCardPaymentDay(0)).toBeUndefined();
    expect(getEntryCardPaymentDay({})).toBe(14);
    expect(getEntryCardPaymentDay({ cardPaymentDay: 25 })).toBe(25);
    expect(getEntryCardPaymentDay(
      { creditCardId: "card-1", cardPaymentDay: 25 },
      [{ id: "card-1", name: "생활비 카드", statementClosingDay: 20, paymentDay: 12 }],
    )).toBe(12);
    expect(normalizeAggregationStatus("review")).toBe("review");
    expect(normalizeAggregationStatus("pending")).toBeUndefined();

    expect(getEntryPaymentMethod({ account: "직접 입력", paymentMethod: "cash" })).toBe("cash");
    expect(getEntryPaymentMethod({ account: "현대", source: "hyundai-card" })).toBe(
      "credit-card",
    );
    expect(getEntryPaymentMethod({ account: "KB", source: "kb-bank" })).toBe("bank-account");
    expect(getEntryPaymentMethod({ account: "급여 통장" })).toBe("bank-account");
    expect(getEntryPaymentMethod({ account: "신용 카드" })).toBe("credit-card");
    expect(getEntryPaymentMethod({ account: "용돈" })).toBe("cash");
    expect(getEntryAggregationStatus({ source: "manual", aggregationStatus: "excluded" })).toBe(
      "excluded",
    );
    expect(getEntryAggregationStatus({ source: "manual" })).toBe("included");
  });

  it("formats accounting month labels and generates namespaced identifiers", () => {
    expect(toMonthKey("2026-07-14")).toBe("2026-07");
    expect(monthLabel("2026-07")).toBe("2026.07");
    expect(monthPeriodLabel("2026-07")).toBe("2026-06-14 ~ 2026-07-13");
    expect(createEntryId()).toMatch(/^entry-/);
    expect(createClassificationRuleId()).toMatch(/^rule-/);
  });

  it("rolls the accounting month on the 14th", () => {
    expect(getAccountingMonthKey("2026-07-13")).toBe("2026-07");
    expect(getAccountingMonthKey("2026-07-14")).toBe("2026-08");
  });

  it("clamps monthly occurrences to the last day", () => {
    expect(getOccurrences([expense], "2026-02-01", "2026-02-28")[0].occurrenceDate).toBe(
      "2026-02-28",
    );
    expect(
      getOccurrences([{ ...expense, occurrenceDay: 0 }], "2026-02-01", "2026-02-28")[0]
        .occurrenceDate,
    ).toBe("2026-02-01");
  });

  it("expands one-off and bounded daily entries", () => {
    const once = { ...expense, id: "once", repeat: "none" as const, date: "2026-02-10" };
    const daily = {
      ...expense,
      id: "daily",
      repeat: "daily" as const,
      date: "2026-02-10",
      endDate: "2026-02-12",
    };
    expect(getOccurrences([once], "2026-02-01", "2026-02-28")).toHaveLength(1);
    expect(getOccurrences([daily], "2026-02-01", "2026-02-28")).toHaveLength(3);
  });

  it("bills an installment purchase one month at a time", () => {
    const installment: LedgerEntry = {
      ...expense,
      id: "installment",
      repeat: "none",
      cadence: "variable",
      date: "2026-03-05",
      amount: 1_200_000,
      paymentMethod: "credit-card",
      installment: { totalAmount: 1_200_000, totalMonths: 12 },
    };

    const approvalMonth = getOccurrences([installment], "2026-03-01", "2026-03-31");
    expect(approvalMonth).toHaveLength(1);
    expect(approvalMonth[0]).toMatchObject({ occurrenceDate: "2026-03-05", amount: 100_000 });

    const wholeSchedule = getOccurrences([installment], "2026-03-01", "2027-03-31");
    expect(wholeSchedule).toHaveLength(12);
    expect(wholeSchedule.reduce((sum, item) => sum + item.amount, 0)).toBe(1_200_000);
    expect(wholeSchedule.at(0)).toMatchObject({ occurrenceDate: "2027-02-05" });
    expect(getOccurrences([installment], "2027-03-01", "2027-03-31")).toHaveLength(0);
  });

  it("stops an amortized loan at its final installment without an end date", () => {
    const loan: LedgerEntry = {
      ...expense,
      id: "matured-loan",
      category: "대출",
      date: "2024-01-15",
      occurrenceDay: 15,
      endDate: null,
      amount: 110_000,
      loan: {
        principalAmount: 1_200_000,
        annualInterestRate: 5,
        totalPaymentMonths: 12,
        monthlyPaymentAmount: 110_000,
        paymentDay: 15,
      },
    };

    expect(getOccurrences([loan], "2024-01-01", "2024-12-31")).toHaveLength(12);
    expect(getOccurrences([loan], "2024-12-01", "2024-12-31")).toHaveLength(1);
    expect(getOccurrences([loan], "2025-01-01", "2025-01-31")).toHaveLength(0);
    expect(getOccurrences([loan], "2026-08-01", "2026-08-31")).toHaveLength(0);
  });

  it("counts every loan installment when the occurrence day precedes the start date", () => {
    const loan: LedgerEntry = {
      ...expense,
      id: "late-start-loan",
      category: "대출",
      date: "2026-01-25",
      occurrenceDay: 5,
      endDate: null,
      amount: 110_000,
      loan: {
        principalAmount: 1_200_000,
        annualInterestRate: 5,
        totalPaymentMonths: 12,
        monthlyPaymentAmount: 110_000,
        paymentDay: 5,
      },
    };

    // The first occurrence is 2026-02-05 because 2026-01-05 precedes the start date.
    const schedule = getOccurrences([loan], "2026-01-01", "2027-06-30");
    expect(schedule).toHaveLength(12);
    expect(schedule.at(-1)).toMatchObject({ occurrenceDate: "2026-02-05" });
    expect(schedule.at(0)).toMatchObject({ occurrenceDate: "2027-01-05" });
  });

  it("keeps a credit line expanding past a fixed installment count", () => {
    const creditLine: LedgerEntry = {
      ...expense,
      id: "credit-line",
      category: "대출",
      date: "2024-01-15",
      occurrenceDay: 15,
      endDate: null,
      amount: 30_000,
      loan: {
        loanKind: "credit-line",
        principalAmount: 5_000_000,
        annualInterestRate: 7,
        monthlyPaymentAmount: 30_000,
        paymentDay: 15,
      },
    };

    expect(getOccurrences([creditLine], "2026-08-01", "2026-08-31")).toHaveLength(1);
  });

  it("excludes review and excluded entries from analytics", () => {
    const analytics = buildLedgerAnalytics(
      {
        ...EMPTY_LEDGER_STATE,
        entries: [expense, { ...expense, id: "excluded", aggregationStatus: "excluded" }],
      },
      "2026-03",
    );
    expect(analytics.monthlyExpense).toBe(100_000);
    expect(analytics.periodCashFlow).toBe(-100_000);
    expect(analytics.trend).toHaveLength(6);
    expect(analytics.dailyBurn).toBeGreaterThan(0);
  });

  it("includes recurring expenses and loans in the fixed-cost summary", () => {
    const income: LedgerEntry = {
      ...expense,
      id: "income",
      title: "급여",
      amount: 1_000_000,
      kind: "income",
      category: "기타",
    };
    const loan: LedgerEntry = {
      ...expense,
      id: "loan",
      title: "주택 대출",
      amount: 300_000,
      category: "대출",
      loan: {
        loanKind: "amortized",
        principalAmount: 3_000_000,
        annualInterestRate: 4,
        totalPaymentMonths: 12,
        monthlyPaymentAmount: 300_000,
        paymentDay: 31,
      },
    };

    const analytics = buildLedgerAnalytics(
      { ...EMPTY_LEDGER_STATE, entries: [income, expense, loan] },
      "2026-03",
    );

    expect(analytics).toMatchObject({
      monthlyIncome: 1_000_000,
      monthlyExpense: 400_000,
      fixedExpense: 400_000,
      freeCashAfterFixed: 600_000,
      monthlyCashFlow: 600_000,
    });
  });

  it("calculates income, budgets, reverse periods, and an empty runway", () => {
    const income: LedgerEntry = {
      ...expense,
      id: "income",
      title: "급여",
      amount: 300_000,
      kind: "income",
      cadence: "variable",
      category: "기타",
    };
    const state = {
      ...EMPTY_LEDGER_STATE,
      entries: [income],
      budgets: { ...EMPTY_LEDGER_STATE.budgets, 기타: 200_000 },
      budgetExcludedCategories: ["대출" as const],
      cashReserve: 500_000,
    };
    const analytics = buildLedgerAnalytics(state, "2026-03", "2026-03-13", "2026-02-14");

    expect(analytics).toMatchObject({
      monthlyIncome: 300_000,
      monthlyExpense: 0,
      variableIncome: 300_000,
      savingsRate: 1,
      dailyBurn: 0,
      runwayDays: null,
      periodIncome: 300_000,
    });
    expect(analytics.categoryMonthly.find((item) => item.category === "기타")).toMatchObject({
      budget: 200_000,
      ratio: 0,
      remaining: 200_000,
    });
    expect(analytics.categoryMonthly.find((item) => item.category === "대출")).toMatchObject({
      isBudgetExcluded: true,
      remaining: 0,
    });
  });

  it("applies the first matching classification rule", () => {
    expect(
      applyClassificationRulesToEntry(
        { ...expense, title: "정기 넷플릭스" },
        [
          {
            id: "rule-1",
            keyword: "넷플릭스",
            target: "title",
            kind: "expense",
            category: "개인 문화비",
            aggregationStatus: "included",
            paymentMethod: "credit-card",
            createdAt: "2026-07-14T00:00:00.000Z",
          },
        ],
      ),
    ).toMatchObject({ category: "개인 문화비", paymentMethod: "credit-card" });
  });

  it("matches classification targets, kind constraints, and default normalization", () => {
    const rule = {
      id: "rule-1",
      keyword: " 자동 이체 ",
      target: "memo" as const,
      kind: "expense" as const,
      category: "보험" as const,
      aggregationStatus: "excluded" as const,
      createdAt: "2026-07-14T00:00:00.000Z",
    };
    const entry = { ...expense, memo: "보험 자동이체" };

    expect(entryMatchesClassificationRule(entry, rule)).toBe(true);
    expect(entryMatchesClassificationRule({ ...entry, kind: "income" }, rule)).toBe(false);
    expect(entryMatchesClassificationRule(entry, { ...rule, keyword: " " })).toBe(false);
    expect(
      entryMatchesClassificationRule(entry, { ...rule, target: "account", keyword: "계좌" }),
    ).toBe(true);
    expect(
      entryMatchesClassificationRule(entry, { ...rule, target: "all", keyword: "고정지출" }),
    ).toBe(true);
    expect(applyClassificationRulesToEntry(entry, [{ ...rule, keyword: "없음" }])).toBe(entry);
    expect(applyClassificationRulesToEntries([entry], [])).toEqual([entry]);
    expect(applyClassificationRulesToEntries([entry], [rule])[0]).toMatchObject({
      category: "보험",
      aggregationStatus: "excluded",
    });

    expect(normalizeClassificationRules(null)).toEqual([]);
    expect(normalizeClassificationRules([null, "rule", { keyword: " " }])).toEqual([]);
    const [normalized] = normalizeClassificationRules([
      {
        keyword: "  카페  ",
        target: "invalid",
        kind: "invalid",
        category: "invalid",
        aggregationStatus: "invalid",
        paymentMethod: "invalid",
      },
    ]);
    expect(normalized).toMatchObject({
      keyword: "카페",
      target: "all",
      kind: "all",
      category: "기타",
      aggregationStatus: "included",
    });
    expect(normalized.id).toMatch(/^rule-/);
    expect(normalized.paymentMethod).toBeUndefined();
    expect(normalized.createdAt).toEqual(expect.any(String));

    expect(
      normalizeClassificationRules([
        {
          id: "kept",
          keyword: "급여",
          target: "title",
          kind: "income",
          category: "기타",
          aggregationStatus: "review",
          paymentMethod: "bank-account",
          createdAt: "2026-07-01T00:00:00.000Z",
        },
      ])[0],
    ).toEqual({
      id: "kept",
      keyword: "급여",
      target: "title",
      kind: "income",
      category: "기타",
      aggregationStatus: "review",
      paymentMethod: "bank-account",
      priority: 10,
      createdAt: "2026-07-01T00:00:00.000Z",
    });
  });

  it("uses merchant aliases and explicit rule priority before creation order", () => {
    const aliased = applyMerchantAliasesToEntry(
      { ...expense, title: "STARBUCKS KOREA 1234" },
      normalizeMerchantAliases([
        { alias: "starbucks korea", canonical: "스타벅스", priority: 20 },
        { alias: "starbucks", canonical: "낮은 우선순위", priority: 10 },
      ]),
    );
    expect(aliased).toMatchObject({
      canonicalMerchant: "스타벅스",
      merchantKey: normalizeMerchantKey("스타벅스"),
    });

    const classified = applyClassificationRulesToEntry(aliased, [
      {
        id: "low",
        keyword: "스타벅스",
        target: "merchant",
        kind: "expense",
        category: "개인 생활비",
        aggregationStatus: "included",
        priority: 10,
        createdAt: "2026-01-01T00:00:00.000Z",
      },
      {
        id: "high",
        keyword: "스타벅스",
        target: "merchant",
        kind: "expense",
        category: "개인 식비/카페",
        aggregationStatus: "included",
        priority: 100,
        createdAt: "2026-02-01T00:00:00.000Z",
      },
    ]);
    expect(classified).toMatchObject({
      category: "개인 식비/카페",
      classificationSource: "rule",
      classificationRuleId: "high",
    });
  });

  it("builds edit-history recommendations and source freshness", () => {
    const sample = {
      merchantKey: "익명카페",
      merchantName: "익명 카페",
      category: "개인 식비/카페" as const,
      aggregationStatus: "included" as const,
      paymentMethod: "credit-card" as const,
    };
    expect(buildClassificationSuggestions([], [
      { ...sample, entryId: "same-entry" },
      { ...sample, entryId: "same-entry" },
    ])).toEqual([]);
    const suggestions = buildClassificationSuggestions([], [
      { ...sample, entryId: "entry-1" },
      { ...sample, entryId: "entry-2" },
    ]);
    expect(suggestions).toEqual([
      expect.objectContaining({ merchantName: "익명 카페", sampleCount: 2 }),
    ]);

    expect(buildLedgerSourceFreshness([
      {
        id: "sync-1",
        source: "hyundai-card",
        syncedAt: "2026-08-06T00:00:00.000Z",
        fileName: "fixture.html",
        statementName: "현대카드",
        importedCount: 1,
        skippedCount: 0,
        latestApprovedDate: "2026-08-06",
      },
      {
        id: "sync-2",
        source: "hyundai-card",
        syncedAt: "2026-08-07T00:00:00.000Z",
        fileName: "older-fixture.html",
        statementName: "현대카드 과거 파일",
        importedCount: 0,
        skippedCount: 1,
        latestApprovedDate: "2026-07-31",
      },
    ], "2026-08-07")).toEqual([
      expect.objectContaining({
        source: "hyundai-card",
        lastImportedAt: "2026-08-07T00:00:00.000Z",
        latestApprovedDate: "2026-08-06",
        elapsedDays: 1,
        status: "fresh",
      }),
      expect.objectContaining({ source: "kb-bank", elapsedDays: null, status: "never" }),
    ]);
  });

  it("rejects missing and invalid installment metadata", () => {
    expect(getInstallmentProgress(expense, "2026-03")).toBeNull();
    expect(
      getInstallmentProgress(
        { ...expense, installment: { totalAmount: 0, totalMonths: 1 } },
        "2026-03",
      ),
    ).toBeNull();
    expect(
      getInstallmentProgress(
        { ...expense, installment: { totalAmount: 90_000, totalMonths: 3 } },
        "2025-12",
      ),
    ).toMatchObject({ paidMonths: 0, currentAmount: 0 });
  });

  it("distributes installment remainders without losing one won", () => {
    const progress = getInstallmentProgress(
      {
        ...expense,
        date: "2026-01-14",
        installment: { totalAmount: 100_001, totalMonths: 3 },
      },
      "2026-03",
    );
    expect(progress).toMatchObject({
      paidMonths: 2,
      paidAmount: 66_668,
      remainingAmount: 33_333,
    });
  });

  it("matches the legacy amortized-loan progress rule", () => {
    const summary = buildLoanSummary(
      {
        ...expense,
        id: "loan",
        date: "2026-01-15",
        occurrenceDay: 15,
        category: "대출",
        amount: 110_000,
        loan: {
          principalAmount: 1_200_000,
          annualInterestRate: 5,
          totalPaymentMonths: 12,
          monthlyPaymentAmount: 110_000,
          paymentDay: 15,
        },
      },
      "2026-03-14",
    );
    expect(summary).toMatchObject({ paidMonths: 2, paidPrincipal: 200_000, remainingPrincipal: 1_000_000 });
  });

  it("separates principal and interest and reflects due payments using the schedule", () => {
    const loanEntry: LedgerEntry = {
      ...expense,
      date: "2026-01-15",
      occurrenceDay: 15,
      category: "대출",
      amount: 110_000,
      loan: {
        principalAmount: 1_200_000,
        annualInterestRate: 5,
        totalPaymentMonths: 12,
        monthlyPaymentAmount: 110_000,
        paymentDay: 15,
      },
    };

    expect(getLoanMonthlyPayment(loanEntry, "2026-03", "2026-03-14")).toMatchObject({
      contractualDate: "2026-03-15", dueDate: "2026-03-16",
      installmentNumber: 3,
      principalAmount: 100_000,
      interestAmount: 10_000,
      totalAmount: 110_000,
      isPaid: false,
    });
    expect(getLoanMonthlyPayment(loanEntry, "2026-03", "2026-03-16"))
      .toMatchObject({ isPaid: true, paymentBasis: "schedule", actualDate: null });
  });

  it("adjusts a month-end payment date and stops progress when a loan ends", () => {
    const loanEntry: LedgerEntry = {
      ...expense,
      date: "2026-01-31",
      endDate: "2026-02-14",
      category: "대출",
      amount: 110_000,
      loan: {
        principalAmount: 1_200_000,
        annualInterestRate: 5,
        totalPaymentMonths: 12,
        monthlyPaymentAmount: 110_000,
        paymentDay: 31,
      },
    };

    expect(getLoanMonthlyPayment(
      { ...loanEntry, endDate: null },
      "2026-02",
      "2026-02-27",
    )).toMatchObject({
      contractualDate: "2026-02-28", dueDate: "2026-03-03",
      isPaid: false,
    });
    expect(getLoanMonthlyPayment(loanEntry, "2026-02", "2026-02-28")).toBeNull();
    expect(buildLoanSummary(loanEntry, "2026-03-31")).toMatchObject({
      paidMonths: 1,
      paidPrincipal: 100_000,
    });
  });

  it("uses explicitly paid principal for a credit line", () => {
    const creditLine: LedgerEntry = {
      ...expense,
      amount: 5_000,
      loan: {
        loanKind: "credit-line",
        principalAmount: 1_000_000,
        paidPrincipalAmount: 250_000,
        annualInterestRate: 5,
        monthlyPaymentAmount: 5_000,
      },
    };
    const summary = buildLoanSummary(creditLine, "2026-03-14");

    expect(summary).toMatchObject({ paidMonths: null, remainingPrincipal: 750_000, repaymentRate: 0.25 });
    expect(getLoanMonthlyPayment(creditLine, "2026-03", "2026-03-14")).toMatchObject({
      dueDate: "2026-03-31",
      installmentNumber: null,
      principalAmount: 0,
      interestAmount: 5_000,
      totalAmount: 5_000,
      isPaid: false,
    });
  });

  it("handles missing loans and amortized payments before their first due date", () => {
    expect(buildLoanSummary(expense, "2026-03-14")).toBeNull();
    expect(
      buildLoanSummary(
        {
          ...expense,
          date: "2026-03-31",
          loan: {
            principalAmount: 0,
            annualInterestRate: 5,
            totalPaymentMonths: 12,
            monthlyPaymentAmount: 10_000,
            paymentDay: 31,
          },
        },
        "2026-03-01",
      ),
    ).toMatchObject({ paidMonths: 0, repaymentRate: 0 });
  });
});
