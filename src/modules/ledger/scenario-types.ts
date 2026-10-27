import type { AvailableItem, CashflowProjection } from "@/modules/ledger/cashflow";
import type { LedgerState } from "@/modules/ledger/domain";

/** A comparison always uses one immutable, server-captured set of inputs. */
export type ScenarioBaseline = {
  version: 1;
  capturedAt: string;
  startDate: string;
  endDate: string;
  openingBalance: number;
  state: LedgerState;
  items: AvailableItem[];
};

export type ScenarioOverride = {
  entryId: string;
  /** null means cancellation from effectiveDate, including that date. */
  amount: number | null;
  effectiveDate: string;
};

export type ExpenseScenario = {
  id: string;
  name: string;
  overrides: ScenarioOverride[];
};

export type ScenarioWorkspace = {
  baseline: ScenarioBaseline;
  scenarios: ExpenseScenario[];
  revision: number;
  revisionToken: string;
  updatedAt: string;
};

export type ScenarioPageData = {
  workspace: ScenarioWorkspace | null;
  currentBaseline: ScenarioBaseline;
  currentBaselineToken: string;
};

export type ScenarioMonth = {
  month: string;
  startDate: string;
  endDate: string;
  minimumCashBalance: number;
  minimumCashDate: string;
  requiredCash: number;
  expense: number;
  expenseReduction: number;
  finalCashBalance: number;
};

export type ScenarioResult = {
  id: string;
  name: string;
  projection: CashflowProjection;
  months: ScenarioMonth[];
  minimumCashBalance: number;
  minimumCashDate: string;
  expenseReduction: number;
  availableBalanceDifference: number;
};
