import { describe, expect, it } from "vitest";
import { paginateTaskBranches } from "@/modules/tasks/pagination";

describe("task branch pagination", () => {
  it("keeps children with their parent across pages even when a child sorts first", () => {
    const tasks = [
      { id: "child", parentTaskId: "parent" },
      { id: "first", parentTaskId: null },
      { id: "parent", parentTaskId: null },
      { id: "grandchild", parentTaskId: "child" },
      { id: "last", parentTaskId: null },
    ];
    expect(paginateTaskBranches(tasks, 1, 2)).toMatchObject({ total: 5, pageCount: 2, hasMore: true, tasks: [tasks[1], tasks[2], tasks[0], tasks[3]] });
    expect(paginateTaskBranches(tasks, 2, 2).tasks).toEqual([tasks[4]]);
  });

  it("exposes tasks beyond the old 200 item cap and clamps stale pages after deletion", () => {
    const tasks = Array.from({ length: 251 }, (_, index) => ({ id: String(index), parentTaskId: null }));
    expect(paginateTaskBranches(tasks, 6)).toMatchObject({ page: 6, pageCount: 6, total: 251, tasks: [tasks[250]], hasMore: false });
    expect(paginateTaskBranches(tasks.slice(0, 20), 6)).toMatchObject({ page: 1, total: 20 });
    expect(paginateTaskBranches([], 5)).toMatchObject({ page: 1, pageCount: 1, total: 0, tasks: [] });
  });
});
