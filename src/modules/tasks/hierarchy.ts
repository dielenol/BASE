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

export type TaskHierarchyContext = Record<
  string,
  { parentTitle: string | null; completionDescendantCount: number }
>;

export type TaskHierarchyRow<T> = { task: T; depth: number };

export type TaskHierarchyBranch<T> = {
  root: T;
  rows: TaskHierarchyRow<T>[];
};

export function buildTaskHierarchyBranches<
  T extends { id: string; parentTaskId: string | null },
>(
  tasks: readonly T[],
  compareTasks: (left: T, right: T) => number,
): TaskHierarchyBranch<T>[] {
  const visibleIds = new Set(tasks.map((task) => task.id));
  const children = new Map<string, T[]>();
  for (const task of tasks) {
    if (!task.parentTaskId || !visibleIds.has(task.parentTaskId)) continue;
    children.set(task.parentTaskId, [
      ...(children.get(task.parentTaskId) ?? []),
      task,
    ]);
  }

  const roots = [...tasks]
    .filter((task) => !task.parentTaskId || !visibleIds.has(task.parentTaskId))
    .sort(compareTasks);
  const flatten = (
    task: T,
    depth: number,
    visited: Set<string>,
  ): TaskHierarchyRow<T>[] => {
    if (visited.has(task.id)) return [];
    const nextVisited = new Set(visited).add(task.id);
    return [
      { task, depth },
      ...[...(children.get(task.id) ?? [])]
        .sort(compareTasks)
        .flatMap((child) => flatten(child, depth + 1, nextVisited)),
    ];
  };

  return roots.map((root) => ({
    root,
    rows: flatten(root, 0, new Set()),
  }));
}

export function reorderTaskHierarchyBranches<
  T extends { id: string; parentTaskId: string | null },
>(
  branches: readonly TaskHierarchyBranch<T>[],
  activeRootId: string,
  targetRootId: string,
) {
  const currentIndex = branches.findIndex(
    (branch) => branch.root.id === activeRootId && !branch.root.parentTaskId,
  );
  const targetIndex = branches.findIndex(
    (branch) => branch.root.id === targetRootId && !branch.root.parentTaskId,
  );
  if (currentIndex < 0 || targetIndex < 0 || currentIndex === targetIndex) {
    return [...branches];
  }

  const next = [...branches];
  const [moved] = next.splice(currentIndex, 1);
  if (!moved) return [...branches];
  next.splice(targetIndex, 0, moved);
  return next;
}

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
