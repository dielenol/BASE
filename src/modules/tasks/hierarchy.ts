import type { TaskStatus } from "@/modules/tasks/types";

export const HIERARCHY_CONFIRMATION_ERROR_CODE = "HIERARCHY_CONFIRMATION_REQUIRED";
export const HIERARCHY_CONFIRMATION_KIND = "task-hierarchy-action";

export type TaskHierarchyAction =
  | "status"
  | "update"
  | "move"
  | "trash"
  | "restore"
  | "delete";

export type TaskHierarchyConfirmationDetails = {
  kind: typeof HIERARCHY_CONFIRMATION_KIND;
  action: TaskHierarchyAction;
  subjectTitle: string;
  descendantCount: number;
  nextStatus?: TaskStatus;
  allowSelfOnly?: true;
};

export function isTaskHierarchyConfirmationDetails(
  value: unknown,
): value is TaskHierarchyConfirmationDetails {
  if (!isRecord(value)) return false;
  return (
    value.kind === HIERARCHY_CONFIRMATION_KIND &&
    isTaskHierarchyAction(value.action) &&
    typeof value.subjectTitle === "string" &&
    Number.isInteger(value.descendantCount) &&
    Number(value.descendantCount) > 0 &&
    (value.nextStatus === undefined || isTaskStatus(value.nextStatus)) &&
    (value.allowSelfOnly === undefined || value.allowSelfOnly === true)
  );
}

function isTaskHierarchyAction(value: unknown): value is TaskHierarchyAction {
  return ["status", "update", "move", "trash", "restore", "delete"].includes(String(value));
}

function isTaskStatus(value: unknown): value is TaskStatus {
  return ["inbox", "active", "waiting", "someday", "done", "canceled"].includes(String(value));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
