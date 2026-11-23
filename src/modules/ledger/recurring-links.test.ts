import { beforeEach, describe, expect, it, vi } from "vitest";

import type { LedgerEntry } from "./domain";
import { saveRecurringLink } from "./recurring-links";

const mocks = vi.hoisted(() => ({ transaction: vi.fn(), readLedgerState: vi.fn() }));
vi.mock("@/db/client", () => ({ getDb: () => ({ transaction: mocks.transaction }) }));
vi.mock("@/modules/ledger/repository", () => ({ readLedgerState: mocks.readLedgerState }));

// Current recurring-holiday rules roll Oct 3 to Oct 12 without ad hoc holidays.
const scheduled: LedgerEntry = {
  id: "loan", title: "대출", date: "2082-10-03", occurrenceDay: 3, endDate: "2082-10-03", amount: 110_000,
  kind: "expense", cadence: "fixed", category: "대출", repeat: "monthly", account: "은행",
  paymentMethod: "bank-account", settled: true,
  loan: { principalAmount: 1_200_000, annualInterestRate: 5, totalPaymentMonths: 1,
    monthlyPaymentAmount: 110_000, paymentDay: 3 },
};
const actual: LedgerEntry = { ...scheduled, id: "actual", loan: null, repeat: "none", occurrenceDay: null,
  endDate: null, cadence: "variable", source: "kb-bank" };
const input = { actualEntryId: actual.id, recurringEntryId: scheduled.id, occurrenceDate: "2082-10-03", decision: "separate" as const };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.transaction.mockImplementation(async (callback) => callback({
    execute: vi.fn(),
    select: () => ({ from: () => ({ where: () => ({ orderBy: () => ({ for: async () => [scheduled, actual] }) }) }) }),
    update: () => ({ set: () => ({ where: () => ({ returning: async () => [{ id: actual.id }] }) }) }),
  }));
  mocks.readLedgerState.mockResolvedValue({ entries: [scheduled, actual], creditCards: [] });
});

describe("recurring link command banking closure compatibility", () => {
  it("lets the user separate the server-confirmed legacy automatic pair beyond seven days", async () => {
    await expect(saveRecurringLink("owner", input)).resolves.toEqual({ id: actual.id });
  });

  it("keeps the ordinary new manual matching window at seven effective days", async () => {
    await expect(saveRecurringLink("owner", { ...input, decision: "matched" })).rejects.toMatchObject({ code: "INVALID_RECURRING_LINK" });
  });

  it.each([
    { title: "다른 거래" },
    { amount: 109_999 },
    { date: "2082-10-02" },
  ])("rejects separating a transaction without the exact automatic pair: %o", async (patch) => {
    mocks.readLedgerState.mockResolvedValue({ entries: [scheduled, { ...actual, ...patch }], creditCards: [] });
    await expect(saveRecurringLink("owner", input)).rejects.toMatchObject({ code: "INVALID_RECURRING_LINK" });
  });

  it("rejects the fallback when competing exact withdrawals leave no automatic match", async () => {
    mocks.readLedgerState.mockResolvedValue({ entries: [scheduled, actual, { ...actual, id: "other" }], creditCards: [] });
    await expect(saveRecurringLink("owner", input)).rejects.toMatchObject({ code: "INVALID_RECURRING_LINK" });
  });
});
