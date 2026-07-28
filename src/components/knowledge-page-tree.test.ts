import { describe, expect, it } from "vitest";

import {
  filterCollapsedTree,
  flattenTree,
  projectIndentMove,
  projectOutdentMove,
  projectTreeMove,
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
    iconAssetId: null,
    isHome,
    position,
    updatedAt: "2026-07-23T00:00:00.000Z",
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

  it("hides descendants of a collapsed page", () => {
    const tree = flattenTree([
      page("home", null, 0, true),
      page("child", "home", 0),
      page("grandchild", "child", 0),
    ]);

    expect(filterCollapsedTree(tree, new Set(["child"])).map((document) => document.id)).toEqual([
      "home",
      "child",
    ]);
  });

  it("projects nesting, indent and outdent without moving above the game home", () => {
    const tree = flattenTree([
      page("home", null, 0, true),
      page("first", "home", 0),
      page("second", "home", 1),
      page("nested", "first", 0),
    ]);

    expect(projectTreeMove(tree, "second", "first", 30)).toMatchObject({
      parentId: "first",
      mode: "inside",
    });
    expect(projectIndentMove(tree, "second")).toMatchObject({ parentId: "first", mode: "inside" });
    expect(projectOutdentMove(tree, "nested")).toMatchObject({ parentId: "home", mode: "outdent" });
    expect(projectOutdentMove(tree, "first")).toBeNull();
  });

  it("projects sibling reordering and rejects moves into a descendant", () => {
    const tree = flattenTree([
      page("home", null, 0, true),
      page("first", "home", 0),
      page("second", "home", 1),
      page("third", "home", 2),
      page("nested", "first", 0),
    ]);

    expect(projectTreeMove(tree, "first", "second", 0)).toEqual({
      parentId: "home",
      position: 1,
      mode: "reorder",
    });
    expect(projectTreeMove(tree, "third", "second", 0)).toEqual({
      parentId: "home",
      position: 1,
      mode: "reorder",
    });
    expect(projectTreeMove(tree, "first", "nested", 30)).toBeNull();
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
