import { describe, expect, it } from "vitest";

import {
  flattenTree,
  type KnowledgeTreeDocument,
} from "@/components/knowledge-page-tree";

function page(
  id: string,
  parentId: string | null,
  position: number,
  isHome = false,
): KnowledgeTreeDocument {
  return {
    id,
    gameId: "game-1",
    parentId,
    title: id,
    icon: null,
    isHome,
    position,
  };
}

describe("flattenTree", () => {
  it("keeps the home page first and flattens children by position", () => {
    const tree = flattenTree([
      page("child-b", "home", 1),
      page("grandchild", "child-a", 0),
      page("home", null, 3, true),
      page("child-a", "home", 0),
    ]);

    expect(tree.map(({ id, depth }) => ({ id, depth }))).toEqual([
      { id: "home", depth: 0 },
      { id: "child-a", depth: 1 },
      { id: "grandchild", depth: 2 },
      { id: "child-b", depth: 1 },
    ]);
  });

  it("does not recurse forever when legacy rows contain a cycle", () => {
    const tree = flattenTree([
      page("cycle-a", "cycle-b", 0),
      page("cycle-b", "cycle-a", 1),
    ]);

    expect(tree).toEqual([
      expect.objectContaining({ id: "cycle-a", parentId: null, depth: 0 }),
      expect.objectContaining({ id: "cycle-b", parentId: null, depth: 0 }),
    ]);
  });
});
