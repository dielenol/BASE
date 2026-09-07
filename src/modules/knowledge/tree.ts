import { MAX_DOCUMENT_DEPTH } from "@/modules/knowledge/domain";

const HORIZONTAL_MOVE_THRESHOLD = 24;

export type KnowledgeTreeDocument = {
  id: string;
  gameId: string | null;
  parentId: string | null;
  title: string;
  icon: string | null;
  iconAssetId: string | null;
  isHome: boolean;
  position: number;
  updatedAt: string;
};

export type FlatTreeDocument = KnowledgeTreeDocument & { depth: number };
export type TreeMoveMode = "reorder" | "inside" | "outdent";
export type TreeMoveProjection = {
  parentId: string | null;
  position: number;
  mode: TreeMoveMode;
};

export type KnowledgeTreeIndex = ReturnType<typeof createKnowledgeTreeIndex>;

export function flattenTree(documents: KnowledgeTreeDocument[]) {
  const ordered = [...documents].sort(
    (left, right) => Number(right.isHome) - Number(left.isHome) || left.position - right.position,
  );
  const children = groupChildren(ordered);
  const result: FlatTreeDocument[] = [];
  const visited = new Set<string>();
  const stack = (children.get(null) ?? []).map((document) => ({ document, depth: 0 })).reverse();

  while (stack.length > 0) {
    const { document, depth } = stack.pop()!;
    if (visited.has(document.id)) continue;
    visited.add(document.id);
    result.push({ ...document, depth });
    const nested = children.get(document.id) ?? [];
    for (let index = nested.length - 1; index >= 0; index -= 1) {
      stack.push({ document: nested[index], depth: depth + 1 });
    }
  }

  // Keep legacy orphan/cyclic rows reachable as roots, matching the existing UI fallback.
  for (const document of ordered) {
    if (visited.has(document.id)) continue;
    visited.add(document.id);
    result.push({ ...document, parentId: null, depth: 0 });
  }
  return result;
}

export function createKnowledgeTreeIndex(documents: KnowledgeTreeDocument[]) {
  const tree = flattenTree(documents);
  const byId = new Map(tree.map((document) => [document.id, document]));
  const childrenByParent = groupChildren(tree);
  const siblingIndex = new Map<string, number>();
  for (const siblings of childrenByParent.values()) {
    siblings.sort((left, right) => left.position - right.position || left.id.localeCompare(right.id));
    siblings.forEach((document, index) => siblingIndex.set(document.id, index));
  }
  const preorderIndex = new Map(tree.map((document, index) => [document.id, index]));
  const subtreeEnd = new Map(preorderIndex);
  const subtreeHeight = new Map<string, number>();
  for (let index = tree.length - 1; index >= 0; index -= 1) {
    const document = tree[index];
    const height = subtreeHeight.get(document.id) ?? 1;
    subtreeHeight.set(document.id, height);
    if (document.parentId) {
      subtreeHeight.set(document.parentId, Math.max(subtreeHeight.get(document.parentId) ?? 1, height + 1));
      subtreeEnd.set(document.parentId, Math.max(subtreeEnd.get(document.parentId)!, subtreeEnd.get(document.id)!));
    }
  }
  return { tree, byId, childrenByParent, siblingIndex, preorderIndex, subtreeEnd, subtreeHeight };
}

export function filterCollapsedTree(tree: FlatTreeDocument[], collapsedIds: ReadonlySet<string>) {
  const hiddenParents = new Set<string>();
  return tree.filter((document) => {
    const hidden = Boolean(document.parentId && hiddenParents.has(document.parentId));
    if (hidden || collapsedIds.has(document.id)) hiddenParents.add(document.id);
    return !hidden;
  });
}

export function projectTreeMove(
  index: KnowledgeTreeIndex,
  documentId: string,
  targetId: string,
  horizontalOffset: number,
): TreeMoveProjection | null {
  const active = index.byId.get(documentId);
  const target = index.byId.get(targetId);
  if (!active || !target || active.isHome || active.gameId !== target.gameId) return null;
  if (isInSubtree(index, active.id, target.id)) return null;

  if (horizontalOffset >= HORIZONTAL_MOVE_THRESHOLD || (target.isHome && active.gameId)) {
    if (!fitsUnderParent(index, active.id, target.id)) return null;
    const childCount = index.childrenByParent.get(target.id)?.length ?? 0;
    return {
      parentId: target.id,
      position: childCount - Number(active.parentId === target.id),
      mode: "inside",
    };
  }

  if (horizontalOffset <= -HORIZONTAL_MOVE_THRESHOLD) return projectOutdentMove(index, active.id);
  if (!fitsUnderParent(index, active.id, target.parentId)) return null;
  return { parentId: target.parentId, position: index.siblingIndex.get(target.id)!, mode: "reorder" };
}

export function projectIndentMove(index: KnowledgeTreeIndex, documentId: string): TreeMoveProjection | null {
  const active = index.byId.get(documentId);
  if (!active || active.isHome) return null;
  const siblings = index.childrenByParent.get(active.parentId)!;
  const previousSibling = siblings[index.siblingIndex.get(active.id)! - 1];
  if (!previousSibling || !fitsUnderParent(index, active.id, previousSibling.id)) return null;
  return {
    parentId: previousSibling.id,
    position: index.childrenByParent.get(previousSibling.id)?.length ?? 0,
    mode: "inside",
  };
}

export function projectOutdentMove(index: KnowledgeTreeIndex, documentId: string): TreeMoveProjection | null {
  const active = index.byId.get(documentId);
  if (!active || active.isHome || !active.parentId) return null;
  const parent = index.byId.get(active.parentId);
  if (!parent || parent.isHome || !fitsUnderParent(index, active.id, parent.parentId)) return null;
  return { parentId: parent.parentId, position: index.siblingIndex.get(parent.id)! + 1, mode: "outdent" };
}

function fitsUnderParent(index: KnowledgeTreeIndex, documentId: string, parentId: string | null) {
  const parent = parentId ? index.byId.get(parentId) : undefined;
  if (parentId && (!parent || isInSubtree(index, documentId, parentId))) return false;
  const depth = parent ? parent.depth + 1 : 0;
  return depth + (index.subtreeHeight.get(documentId) ?? 1) <= MAX_DOCUMENT_DEPTH;
}

function isInSubtree(index: KnowledgeTreeIndex, rootId: string, documentId: string) {
  const position = index.preorderIndex.get(documentId)!;
  return position >= index.preorderIndex.get(rootId)! && position <= index.subtreeEnd.get(rootId)!;
}

function groupChildren<T extends KnowledgeTreeDocument>(documents: T[]) {
  const children = new Map<string | null, T[]>();
  for (const document of documents) {
    const siblings = children.get(document.parentId);
    if (siblings) siblings.push(document);
    else children.set(document.parentId, [document]);
  }
  return children;
}
