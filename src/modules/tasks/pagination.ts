import { buildTaskHierarchyBranches } from "@/modules/tasks/hierarchy";

/** Page complete branches, never splitting a visible parent from its children. */
export function paginateTaskBranches<T extends { id: string; parentTaskId: string | null }>(
  sortedTasks: T[], requestedPage = 1, pageSize = 50,
) {
  const order = new Map(sortedTasks.map((task, index) => [task.id, index]));
  const branches = buildTaskHierarchyBranches(sortedTasks, (a, b) => order.get(a.id)! - order.get(b.id)!);
  const pageCount = Math.max(1, Math.ceil(branches.length / pageSize));
  const page = Math.min(pageCount, Math.max(1, Math.floor(requestedPage)));
  return {
    tasks: branches.slice((page - 1) * pageSize, page * pageSize).flatMap((branch) => branch.rows.map((row) => row.task)),
    total: sortedTasks.length,
    page,
    pageCount,
    hasMore: page < pageCount,
  };
}
