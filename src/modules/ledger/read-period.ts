import { addMonths, getMonthEnd, getMonthStart } from "@/modules/ledger/domain";
import { RECURRING_MATCH_WINDOW_DAYS } from "@/modules/ledger/recurring-reconciliation";

export type LedgerReadPeriod = { startDate: string; endDate: string };

/** Include the dashboard's six accounting months and either order of custom dates. */
export function getLedgerAnalyticsReadPeriod(
  selectedMonth: string,
  periodStart = getMonthStart(selectedMonth),
  periodEnd = getMonthEnd(selectedMonth),
): LedgerReadPeriod {
  const dates = [getMonthStart(addMonths(selectedMonth, -5)), getMonthEnd(selectedMonth), periodStart, periodEnd].sort();
  return { startDate: dates[0], endDate: dates[dates.length - 1] };
}

/** The domain reconciles actual transactions just outside each requested period. */
export function expandLedgerReadPeriod(period: LedgerReadPeriod): LedgerReadPeriod {
  const [startDate, endDate] = [period.startDate, period.endDate].sort();
  return {
    startDate: shiftDate(startDate, -RECURRING_MATCH_WINDOW_DAYS),
    endDate: shiftDate(endDate, RECURRING_MATCH_WINDOW_DAYS),
  };
}

function shiftDate(value: string, days: number) {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
