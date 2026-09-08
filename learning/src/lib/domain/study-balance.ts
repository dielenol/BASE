export const studyActivityTypes = [
  "theory",
  "practice",
  "project",
  "review",
] as const;

export type StudyActivityType = (typeof studyActivityTypes)[number];

/**
 * 계획서 §4의 주당 15시간 배분(이론 4 · 독립 실습 3 · 앱 구현 6 · 회고 2)을
 * 비율로 보관한다. 개인 목표 시간이 달라져도 같은 비율로 환산한다.
 */
export const STUDY_ACTIVITY_PLAN = [
  { type: "theory", label: "이론", planHours: 4 },
  { type: "practice", label: "독립 실습", planHours: 3 },
  { type: "project", label: "앱 구현", planHours: 6 },
  { type: "review", label: "테스트와 회고", planHours: 2 },
] as const satisfies readonly {
  type: StudyActivityType;
  label: string;
  planHours: number;
}[];

const TOTAL_PLAN_HOURS = STUDY_ACTIVITY_PLAN.reduce(
  (total, entry) => total + entry.planHours,
  0,
);

export type StudyBalanceRow = {
  type: StudyActivityType;
  label: string;
  targetMinutes: number;
  actualMinutes: number;
  /** 목표 대비 달성률. 목표가 0이면 100으로 둔다. */
  percent: number;
  /** 양수면 목표를 넘겼고 음수면 모자란 분. */
  deltaMinutes: number;
};

export function buildStudyBalance(
  goalMinutes: number,
  actualByType: ReadonlyMap<string, number>,
): readonly StudyBalanceRow[] {
  const safeGoal = Number.isFinite(goalMinutes) ? Math.max(goalMinutes, 0) : 0;

  return STUDY_ACTIVITY_PLAN.map((entry) => {
    const targetMinutes = Math.round(
      (safeGoal * entry.planHours) / TOTAL_PLAN_HOURS,
    );
    const actualMinutes = actualByType.get(entry.type) ?? 0;

    return {
      type: entry.type,
      label: entry.label,
      targetMinutes,
      actualMinutes,
      percent:
        targetMinutes === 0
          ? 100
          : Math.round((actualMinutes / targetMinutes) * 100),
      deltaMinutes: actualMinutes - targetMinutes,
    };
  });
}

/**
 * 배분이 가장 크게 어긋난 항목. 부족한 쪽을 우선 보고, 모두 채웠으면
 * 가장 많이 초과한 항목을 돌려준다.
 */
export function findLargestImbalance(rows: readonly StudyBalanceRow[]) {
  if (rows.length === 0) return undefined;

  const shortfalls = rows.filter((row) => row.deltaMinutes < 0);
  const pool = shortfalls.length > 0 ? shortfalls : rows;

  return pool.reduce((worst, row) =>
    Math.abs(row.deltaMinutes) > Math.abs(worst.deltaMinutes) ? row : worst,
  );
}
