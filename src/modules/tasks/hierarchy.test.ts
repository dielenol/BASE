import { describe, expect, it } from "vitest";

import {
  buildTaskHierarchyBranches,
  reorderTaskHierarchyBranches,
} from "@/modules/tasks/hierarchy";

const tasks = [
  { id: "root-a", parentTaskId: null },
  { id: "child-a", parentTaskId: "root-a" },
  { id: "root-b", parentTaskId: null },
];

describe("task hierarchy branches", () => {
  it("moves a root with its entire descendant branch", () => {
    const orderById = new Map(tasks.map((task, index) => [task.id, index]));
    const branches = buildTaskHierarchyBranches(
      tasks,
      (left, right) =>
        (orderById.get(left.id) ?? 0) - (orderById.get(right.id) ?? 0),
    );

    const reordered = reorderTaskHierarchyBranches(branches, "root-a", "root-b");

    expect(reordered.flatMap((branch) => branch.rows.map((row) => row.task.id)))
      .toEqual(["root-b", "root-a", "child-a"]);
    expect(branches.flatMap((branch) => branch.rows.map((row) => row.task.id)))
      .toEqual(["root-a", "child-a", "root-b"]);
  });

  it("does not reorder an individual subtask outside its branch", () => {
    const branches = buildTaskHierarchyBranches(tasks, () => 0);

    const reordered = reorderTaskHierarchyBranches(branches, "child-a", "root-b");

    expect(reordered).toEqual(branches);
  });
});
