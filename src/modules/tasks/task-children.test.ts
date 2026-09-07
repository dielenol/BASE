import { describe, expect, it } from "vitest";

import { buildTaskChildren } from "@/modules/tasks/task-children";

describe("task children", () => {
  it("preserves sibling order and metadata while excluding unrelated branches", () => {
    const rows = [
      { id: "second", parentTaskId: "root", title: "먼저 정렬된 작업" },
      { id: "grandchild", parentTaskId: "first", title: "손자" },
      { id: "unrelated", parentTaskId: "other", title: "다른 가지" },
      { id: "first", parentTaskId: "root", title: "다음 작업" },
      { id: "root", parentTaskId: null, title: "상위 작업" },
    ];

    expect(buildTaskChildren(["root", "empty"], rows)).toEqual({
      root: [
        { ...rows[0], children: [] },
        { ...rows[3], children: [{ ...rows[1], children: [] }] },
      ],
      empty: [],
    });
    expect(rows.every((row) => !("children" in row))).toBe(true);
  });

  it("builds independent trees for overlapping root selections", () => {
    const rows = [
      { id: "child", parentTaskId: "root" },
      { id: "grandchild", parentTaskId: "child" },
    ];
    const result = buildTaskChildren(["root", "child"], rows);

    expect(result.root[0].children).toEqual(result.child);
    expect(result.root[0].children[0]).not.toBe(result.child[0]);
    result.child.splice(0, 1);
    expect(result.root[0].children).toHaveLength(1);
  });

  it("cuts self-parent links and cycles without hiding valid siblings", () => {
    const rows = [
      { id: "root", parentTaskId: "child" },
      { id: "child", parentTaskId: "root" },
      { id: "sibling", parentTaskId: "root" },
      { id: "self", parentTaskId: "self" },
    ];

    expect(buildTaskChildren(["root", "child", "self"], rows)).toEqual({
      root: [{ ...rows[1], children: [] }, { ...rows[2], children: [] }],
      child: [{ ...rows[0], children: [{ ...rows[2], children: [] }] }],
      self: [],
    });
  });

  it("supports deep branches without overflowing the call stack", () => {
    const depth = 20_000;
    const rows = Array.from({ length: depth }, (_, index) => ({
      id: String(index + 1),
      parentTaskId: String(index),
    }));
    let children = buildTaskChildren(["0"], rows)["0"];
    let visited = 0;
    while (children.length > 0) {
      visited += 1;
      expect(children).toHaveLength(1);
      children = children[0].children;
    }
    expect(visited).toBe(depth);
  });
});
