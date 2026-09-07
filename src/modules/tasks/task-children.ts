type TaskChild<T> = T & { children: TaskChild<T>[] };

export function buildTaskChildren<
  T extends { id: string; parentTaskId: string | null },
>(rootTaskIds: readonly string[], rows: readonly T[]): Record<string, TaskChild<T>[]> {
  const childrenByParent = new Map<string, T[]>();
  for (const task of rows) {
    if (task.parentTaskId === null) continue;
    const siblings = childrenByParent.get(task.parentTaskId);
    if (siblings) siblings.push(task);
    else childrenByParent.set(task.parentTaskId, [task]);
  }

  return Object.fromEntries(rootTaskIds.map((rootTaskId) => {
    const children: TaskChild<T>[] = [];
    const path = new Set([rootTaskId]);
    const stack = [{ parentTaskId: rootTaskId, children, nextIndex: 0 }];

    // Keep both the traversal and cycle guard iterative so deeply nested tasks
    // cannot overflow the call stack. Siblings retain the repository's ordering.
    while (stack.length > 0) {
      const frame = stack[stack.length - 1];
      const task = childrenByParent.get(frame.parentTaskId)?.[frame.nextIndex++];
      if (!task) {
        path.delete(frame.parentTaskId);
        stack.pop();
        continue;
      }
      if (path.has(task.id)) continue;

      const child: TaskChild<T> = { ...task, children: [] };
      frame.children.push(child);
      path.add(task.id);
      stack.push({ parentTaskId: task.id, children: child.children, nextIndex: 0 });
    }

    return [rootTaskId, children];
  }));
}
