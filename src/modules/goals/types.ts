export type GoalStatus = "active" | "completed" | "archived";
export type GoalSummary = {
  id: string;
  title: string;
  description: string | null;
  areaId: string | null;
  areaName: string | null;
  dueOn: string | null;
  progressPercent: number;
  status: GoalStatus;
  projects: Array<{ id: string; name: string }>;
};
export const goalStatusLabels: Record<GoalStatus, string> = { active: "진행 중", completed: "완료", archived: "보관" };
