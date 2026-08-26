export type WeeklyReviewFocusItems = [string, string, string];

export type WeeklyReviewSnapshotV1 = {
  version: 1;
  period: {
    weekStart: string;
    periodEnd: string;
    timeZone: string;
    capturedAt: string;
  };
  tasks: {
    createdCount: number;
    completedCount: number;
    completedEstimatedMinutes: number;
    completedUnestimatedCount: number;
    outstandingCount: number;
  };
  projects: {
    progressedCount: number;
    progressedNames: string[];
    completedCount: number;
    noNextActionCount: number;
    noNextActionNames: string[];
  };
  calendar: {
    status: "available" | "unavailable";
    busyMinutes: number | null;
    taskBlockMinutes: number;
  };
  ledger: {
    income: number;
    expense: number;
    cashFlow: number;
    previousComparableExpense: number;
    expenseDelta: number;
    expenseChangeRate: number | null;
  };
};
