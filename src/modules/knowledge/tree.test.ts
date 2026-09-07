import { describe, expect, it } from "vitest";

import {
  createKnowledgeTreeIndex,
  filterCollapsedTree,
  flattenTree,
  projectIndentMove,
  projectOutdentMove,
  projectTreeMove,
  type KnowledgeTreeDocument,
} from "@/modules/knowledge/tree";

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

    expect(projectTreeMove(createKnowledgeTreeIndex(tree), "second", "first", 30)).toMatchObject({
      parentId: "first",
      mode: "inside",
    });
    expect(projectIndentMove(createKnowledgeTreeIndex(tree), "second")).toMatchObject({ parentId: "first", mode: "inside" });
    expect(projectOutdentMove(createKnowledgeTreeIndex(tree), "nested")).toMatchObject({ parentId: "home", mode: "outdent" });
    expect(projectOutdentMove(createKnowledgeTreeIndex(tree), "first")).toBeNull();
  });

  it("projects sibling reordering and rejects moves into a descendant", () => {
    const tree = flattenTree([
      page("home", null, 0, true),
      page("first", "home", 0),
      page("second", "home", 1),
      page("third", "home", 2),
      page("nested", "first", 0),
    ]);

    expect(projectTreeMove(createKnowledgeTreeIndex(tree), "first", "second", 0)).toEqual({
      parentId: "home",
      position: 1,
      mode: "reorder",
    });
    expect(projectTreeMove(createKnowledgeTreeIndex(tree), "third", "second", 0)).toEqual({
      parentId: "home",
      position: 1,
      mode: "reorder",
    });
    expect(projectTreeMove(createKnowledgeTreeIndex(tree), "first", "nested", 30)).toBeNull();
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

  it("retains orphan rows as roots without mutating source documents", () => {
    const documents = [page("orphan", "missing", 1), page("child", "orphan", 0)];
    expect(flattenTree(documents).map(({ id, parentId, depth }) => ({ id, parentId, depth }))).toEqual([
      { id: "child", parentId: null, depth: 0 },
      { id: "orphan", parentId: null, depth: 0 },
    ]);
    expect(documents[0].parentId).toBe("missing");
  });

  it("accounts for the entire subtree before allowing nesting or cross-parent reordering", () => {
    const documents = [page("home", null, 0, true), page("previous", "home", 0)];
    for (let depth = 1; depth <= 7; depth += 1) {
      documents.push(page(`deep-${depth}`, depth === 1 ? "home" : `deep-${depth - 1}`, 1));
    }
    const index = createKnowledgeTreeIndex(documents);

    expect(projectIndentMove(index, "deep-1")).toBeNull();
    expect(projectTreeMove(index, "deep-1", "previous", 30)).toBeNull();
    expect(projectTreeMove(index, "previous", "deep-7", 30)).toBeNull();
    expect(projectTreeMove(index, "previous", "deep-6", 30)).toMatchObject({ parentId: "deep-6" });
    expect(projectTreeMove(index, "deep-1", "deep-7", 0)).toBeNull();

    const otherBranch = [...documents, page("target-parent", "previous", 0), page("target", "target-parent", 0)];
    expect(projectTreeMove(createKnowledgeTreeIndex(otherBranch), "deep-1", "target", 0)).toBeNull();
    expect(projectOutdentMove(index, "deep-2")).toMatchObject({ parentId: "home" });
  });

  it("keeps sibling move positions stable and excludes the moved child when appending", () => {
    const index = createKnowledgeTreeIndex([
      page("home", null, 0, true),
      page("a", "home", 0),
      page("b", "home", 1),
      page("c", "home", 2),
      page("nested", "a", 0),
    ]);
    expect(projectTreeMove(index, "a", "c", 0)).toEqual({ parentId: "home", position: 2, mode: "reorder" });
    expect(projectTreeMove(index, "c", "a", 0)).toEqual({ parentId: "home", position: 0, mode: "reorder" });
    expect(projectTreeMove(index, "nested", "home", 0)).toEqual({ parentId: "home", position: 3, mode: "inside" });
    expect(projectTreeMove(index, "a", "home", 0)).toEqual({ parentId: "home", position: 2, mode: "inside" });
    expect(projectTreeMove(index, "home", "a", 30)).toBeNull();
    expect(projectTreeMove(index, "missing", "a", 0)).toBeNull();
  });

  it("indexes broad trees once for repeated row projections", () => {
    const documents = Array.from({ length: 5_000 }, (_, position) => page(`page-${position}`, "home", position));
    const index = createKnowledgeTreeIndex([page("home", null, 0, true), ...documents]);
    expect(index.tree).toHaveLength(5_001);
    expect(index.subtreeHeight.get("home")).toBe(2);
    for (let position = 1; position < documents.length; position += 1) {
      expect(projectIndentMove(index, documents[position].id)).toEqual({
        parentId: documents[position - 1].id, position: 0, mode: "inside",
      });
    }
  });
});
