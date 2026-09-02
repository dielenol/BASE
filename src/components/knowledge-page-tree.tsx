"use client";

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragMoveEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ChevronDown,
  ChevronRight,
  Copy,
  FileText,
  GripVertical,
  Loader2,
  Menu,
  MoreHorizontal,
  MoveLeft,
  MoveRight,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { useLinkStatus } from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { IntentPrefetchLink } from "@/components/intent-prefetch-link";
import { KnowledgeIcon } from "@/components/knowledge-icon";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";
import { cn } from "@/lib/utils";
import { knowledgeDocumentHref } from "@/modules/knowledge/paths";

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

type FlatTreeDocument = KnowledgeTreeDocument & { depth: number };
type TreeMoveMode = "reorder" | "inside" | "outdent";
type TreeMoveProjection = {
  parentId: string | null;
  position: number;
  mode: TreeMoveMode;
};

export function KnowledgePageTree({
  documents,
  activeDocumentId,
  gameId,
  label,
}: {
  documents: KnowledgeTreeDocument[];
  activeDocumentId: string;
  gameId: string | null;
  label: string;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const tree = flattenTree(documents);

  return (
    <>
      <aside className="hidden min-w-0 border-r pr-4 lg:block">
        <TreePanel
          tree={tree}
          activeDocumentId={activeDocumentId}
          gameId={gameId}
          label={label}
          dndId={`knowledge-tree-desktop-${gameId ?? "general"}`}
        />
      </aside>
      <div className="mb-3 flex lg:hidden">
        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetTrigger asChild>
            <Button variant="outline" size="sm"><Menu /> 페이지 목록</Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-[88vw] max-w-sm p-0">
            <SheetHeader className="border-b">
              <SheetTitle>{label}</SheetTitle>
              <SheetDescription>페이지를 열거나 구조를 정리합니다.</SheetDescription>
            </SheetHeader>
            <div className="min-h-0 flex-1 p-4">
              <TreePanel
                tree={tree}
                activeDocumentId={activeDocumentId}
                gameId={gameId}
                label={label}
                dndId={`knowledge-tree-mobile-${gameId ?? "general"}`}
                onNavigate={() => setMobileOpen(false)}
              />
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </>
  );
}

function TreePanel({
  tree,
  activeDocumentId,
  gameId,
  label,
  dndId,
  onNavigate,
}: {
  tree: FlatTreeDocument[];
  activeDocumentId: string;
  gameId: string | null;
  label: string;
  dndId: string;
  onNavigate?: () => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());
  const [dragIntent, setDragIntent] = useState<{ overId: string; mode: TreeMoveMode } | null>(null);
  const [renameTarget, setRenameTarget] = useState<FlatTreeDocument | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<FlatTreeDocument | null>(null);
  const visibleTree = filterCollapsedTree(tree, collapsedIds);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function createPage(parentId: string | null) {
    if (parentId) setCollapsedIds((current) => withoutValue(current, parentId));
    startTransition(async () => {
      try {
        const result = await requestJson<{ document: { id: string; gameId: string | null } }>(
          "/api/v1/knowledge/documents",
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ gameId, parentId, title: "제목 없음" }),
          },
          "페이지를 만들지 못했습니다.",
        );
        router.push(knowledgeDocumentHref(result.document));
        onNavigate?.();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "페이지를 만들지 못했습니다."));
      }
    });
  }

  function moveDocument(documentId: string, projection: TreeMoveProjection) {
    if (projection.mode === "inside" && projection.parentId) {
      setCollapsedIds((current) => withoutValue(current, projection.parentId!));
    }
    startTransition(async () => {
      try {
        await requestJson("/api/v1/knowledge/documents/reorder", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            documentId,
            parentId: projection.parentId,
            position: projection.position,
          }),
        }, "페이지 위치를 바꾸지 못했습니다.");
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "페이지 위치를 바꾸지 못했습니다."));
      }
    });
  }

  function handleDragMove(event: DragMoveEvent) {
    const overId = event.over?.id;
    if (!overId) {
      setDragIntent(null);
      return;
    }
    const projection = projectTreeMove(tree, String(event.active.id), String(overId), event.delta.x);
    setDragIntent((current) => {
      if (!projection) return null;
      const next = { overId: String(overId), mode: projection.mode };
      return current?.overId === next.overId && current.mode === next.mode ? current : next;
    });
  }

  function handleDragEnd(event: DragEndEvent) {
    setDragIntent(null);
    if (!event.over || event.active.id === event.over.id) return;
    const documentId = String(event.active.id);
    const projection = projectTreeMove(tree, documentId, String(event.over.id), event.delta.x);
    if (!projection) {
      toast.error("해당 위치로 페이지를 이동할 수 없습니다.");
      return;
    }
    moveDocument(documentId, projection);
  }

  function requestRename(document: FlatTreeDocument) {
    if (document.id === activeDocumentId) {
      onNavigate?.();
      window.setTimeout(() => {
        const titleInput = globalThis.document.querySelector<HTMLInputElement>('[aria-label="문서 제목"]');
        titleInput?.focus();
        titleInput?.select();
      }, 0);
      return;
    }
    setRenameTarget(document);
    setRenameValue(document.title);
  }

  function renameDocument(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const target = renameTarget;
    const title = renameValue.trim();
    if (!target || !title) return;
    startTransition(async () => {
      try {
        await requestJson(`/api/v1/knowledge/documents/${target.id}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ title, baseUpdatedAt: target.updatedAt }),
        }, "페이지 이름을 바꾸지 못했습니다.");
        setRenameTarget(null);
        toast.success("페이지 이름을 변경했습니다.");
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "페이지 이름을 바꾸지 못했습니다."));
      }
    });
  }

  function duplicatePage(document: FlatTreeDocument) {
    startTransition(async () => {
      try {
        const result = await requestJson<{ document: { id: string; gameId: string | null } }>(
          `/api/v1/knowledge/documents/${document.id}/duplicate`,
          { method: "POST" },
          "페이지를 복제하지 못했습니다.",
        );
        toast.success("페이지를 복제했습니다.");
        router.push(knowledgeDocumentHref(result.document));
        onNavigate?.();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "페이지를 복제하지 못했습니다."));
      }
    });
  }

  function deletePage() {
    const target = deleteTarget;
    if (!target) return;
    startTransition(async () => {
      try {
        const result = await requestJson<{ ids?: string[] }>(
          `/api/v1/knowledge/documents/${target.id}`,
          { method: "DELETE" },
          "페이지를 휴지통으로 옮기지 못했습니다.",
        );
        setDeleteTarget(null);
        toast.success("페이지를 휴지통으로 옮겼습니다.");
        const deletedIds = new Set<string>(Array.isArray(result.ids) ? result.ids : [target.id]);
        if (deletedIds.has(activeDocumentId)) {
          const fallback = findDeleteFallback(tree, target, deletedIds);
          router.replace(
            fallback
              ? knowledgeDocumentHref(fallback)
              : gameId
                ? "/games"
                : "/knowledge",
          );
          onNavigate?.();
          return;
        }
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "페이지를 휴지통으로 옮기지 못했습니다."));
      }
    });
  }

  return (
    <>
      <div className="flex h-full min-h-0 flex-col">
        <div className="mb-2 flex items-center justify-between gap-2 px-1">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">{label}</p>
            <p className="mt-0.5 text-[10px] text-muted-foreground/75">옆으로 끌어 중첩 · 반대로 끌어 내어쓰기</p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            disabled={pending}
            onClick={() => createPage(gameId ? tree.find((document) => document.isHome)?.id ?? null : null)}
            aria-label="새 페이지"
          >
            <Plus />
          </Button>
        </div>
        <ScrollArea className="min-h-0 flex-1 pr-2">
          <DndContext
            id={dndId}
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragMove={handleDragMove}
            onDragEnd={handleDragEnd}
            onDragCancel={() => setDragIntent(null)}
          >
            <SortableContext items={visibleTree.map((document) => document.id)} strategy={verticalListSortingStrategy}>
              <nav className="space-y-0.5" aria-label={`${label} 페이지`}>
                {visibleTree.map((document) => {
                  const indentProjection = projectIndentMove(tree, document.id);
                  const outdentProjection = projectOutdentMove(tree, document.id);
                  return (
                    <SortablePage
                      key={document.id}
                      document={document}
                      active={document.id === activeDocumentId}
                      pending={pending}
                      hasChildren={tree.some((item) => item.parentId === document.id)}
                      collapsed={collapsedIds.has(document.id)}
                      dropMode={dragIntent?.overId === document.id ? dragIntent.mode : null}
                      canIndent={Boolean(indentProjection)}
                      canOutdent={Boolean(outdentProjection)}
                      onToggleCollapsed={() => setCollapsedIds((current) => toggledValue(current, document.id))}
                      onCreateChild={() => createPage(document.id)}
                      onRename={() => requestRename(document)}
                      onDuplicate={() => duplicatePage(document)}
                      onIndent={() => indentProjection && moveDocument(document.id, indentProjection)}
                      onOutdent={() => outdentProjection && moveDocument(document.id, outdentProjection)}
                      onDelete={() => setDeleteTarget(document)}
                      onNavigate={onNavigate}
                    />
                  );
                })}
              </nav>
            </SortableContext>
          </DndContext>
        </ScrollArea>
      </div>

      <Dialog open={Boolean(renameTarget)} onOpenChange={(open) => { if (!open) setRenameTarget(null); }}>
        <DialogContent preventOutsideDismiss className="sm:max-w-md">
          <form onSubmit={renameDocument}>
            <DialogHeader>
              <DialogTitle>페이지 이름 변경</DialogTitle>
              <DialogDescription>페이지 트리와 문서 제목에 함께 반영됩니다.</DialogDescription>
            </DialogHeader>
            <Input
              value={renameValue}
              onChange={(event) => setRenameValue(event.target.value)}
              className="my-5"
              aria-label="새 페이지 이름"
              maxLength={200}
              autoFocus
            />
            <DialogFooter>
              <Button type="submit" disabled={pending || !renameValue.trim()}>
                {pending ? <Loader2 className="animate-spin" /> : <Pencil />} 변경
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{deleteTarget?.title} 페이지를 휴지통으로 옮길까요?</AlertDialogTitle>
            <AlertDialogDescription>하위 페이지도 함께 이동되며 지식 휴지통에서 복원할 수 있습니다.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>취소</AlertDialogCancel>
            <AlertDialogAction disabled={pending} onClick={deletePage}>휴지통으로 이동</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function SortablePage({
  document,
  active,
  pending,
  hasChildren,
  collapsed,
  dropMode,
  canIndent,
  canOutdent,
  onToggleCollapsed,
  onCreateChild,
  onRename,
  onDuplicate,
  onIndent,
  onOutdent,
  onDelete,
  onNavigate,
}: {
  document: FlatTreeDocument;
  active: boolean;
  pending: boolean;
  hasChildren: boolean;
  collapsed: boolean;
  dropMode: TreeMoveMode | null;
  canIndent: boolean;
  canOutdent: boolean;
  onToggleCollapsed: () => void;
  onCreateChild: () => void;
  onRename: () => void;
  onDuplicate: () => void;
  onIndent: () => void;
  onOutdent: () => void;
  onDelete: () => void;
  onNavigate?: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: document.id,
    disabled: document.isHome,
  });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "group relative flex h-8 min-w-0 items-center rounded-e-md border-s-2 border-transparent transition-colors",
        active
          ? "border-primary/70 bg-muted/35 font-medium text-foreground"
          : "text-muted-foreground hover:bg-muted/50 hover:text-foreground",
        dropMode === "inside" && "bg-primary/10 ring-1 ring-inset ring-primary/50",
        dropMode === "reorder" && "border-primary bg-primary/5",
        dropMode === "outdent" && "bg-amber-500/10 ring-1 ring-inset ring-amber-500/50",
        isDragging && "z-10 opacity-60 shadow-sm",
      )}
    >
      <IntentPrefetchLink
        href={knowledgeDocumentHref(document)}
        aria-label={document.title}
        aria-current={active ? "page" : undefined}
        onNavigate={onNavigate}
        className="absolute inset-0 z-0 cursor-pointer rounded-e-md outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
      >
        <TreeLinkPendingStatus />
      </IntentPrefetchLink>
      <span
        className="relative z-10 grid size-5 shrink-0 place-items-center"
        style={{ marginLeft: `${document.depth * 12}px` }}
      >
        {hasChildren && (
          <button
            type="button"
            className="grid size-5 place-items-center rounded text-muted-foreground hover:bg-muted"
            onClick={onToggleCollapsed}
            aria-label={`${document.title} ${collapsed ? "펼치기" : "접기"}`}
          >
            {collapsed ? <ChevronRight className="size-3.5" /> : <ChevronDown className="size-3.5" />}
          </button>
        )}
      </span>
      <button
        type="button"
        className={cn(
          "relative z-10 grid size-5 shrink-0 touch-none place-items-center text-muted-foreground opacity-60 focus:opacity-100 sm:opacity-0 sm:group-hover:opacity-100",
          document.isHome && "pointer-events-none opacity-0 sm:opacity-0",
        )}
        aria-label={`${document.title} 순서 변경`}
        disabled={document.isHome}
        {...attributes}
        {...listeners}
      >
        <GripVertical className="size-3" />
      </button>
      <span aria-hidden className="pointer-events-none flex min-w-0 flex-1 items-center gap-2 pe-1 text-sm">
        <span className="grid size-4 shrink-0 place-items-center text-sm">
          <KnowledgeIcon
            assetId={document.iconAssetId}
            text={document.icon}
            fallback={<FileText className="size-3.5 text-muted-foreground" />}
            className="size-4 rounded-sm"
          />
        </span>
        <span className="truncate">{document.title}</span>
      </span>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            className="relative z-10 me-1 opacity-70 focus:opacity-100 data-[state=open]:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
            aria-label={`${document.title} 메뉴`}
          >
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem disabled={pending || document.depth >= 7} onSelect={onCreateChild}>
            <Plus /> 하위 페이지 추가
          </DropdownMenuItem>
          <DropdownMenuItem disabled={pending} onSelect={onRename}>
            <Pencil /> 이름 변경
          </DropdownMenuItem>
          {!document.isHome && (
            <>
              <DropdownMenuItem disabled={pending} onSelect={onDuplicate}>
                <Copy /> 복제
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem disabled={pending || !canIndent} onSelect={onIndent}>
                <MoveRight /> 한 단계 들여쓰기
              </DropdownMenuItem>
              <DropdownMenuItem disabled={pending || !canOutdent} onSelect={onOutdent}>
                <MoveLeft /> 한 단계 내어쓰기
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" disabled={pending} onSelect={onDelete}>
                <Trash2 /> 휴지통으로 이동
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

function TreeLinkPendingStatus() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return (
    <span
      className="pointer-events-none absolute end-8 top-1/2 -translate-y-1/2 text-muted-foreground"
      role="status"
    >
      <Loader2 className="size-3.5 animate-spin" aria-hidden />
      <span className="sr-only">페이지 여는 중</span>
    </span>
  );
}

export function flattenTree(documents: KnowledgeTreeDocument[]) {
  const ordered = [...documents].sort(
    (left, right) => Number(right.isHome) - Number(left.isHome) || left.position - right.position,
  );
  const result: FlatTreeDocument[] = [];
  const visited = new Set<string>();

  const visit = (parentId: string | null, depth: number) => {
    for (const document of ordered.filter((item) => item.parentId === parentId)) {
      if (visited.has(document.id)) continue;
      visited.add(document.id);
      result.push({ ...document, depth });
      visit(document.id, depth + 1);
    }
  };
  visit(null, 0);
  for (const document of ordered) {
    if (!visited.has(document.id)) result.push({ ...document, parentId: null, depth: 0 });
  }
  return result;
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
  tree: FlatTreeDocument[],
  documentId: string,
  targetId: string,
  horizontalOffset: number,
): TreeMoveProjection | null {
  const active = tree.find((document) => document.id === documentId);
  const target = tree.find((document) => document.id === targetId);
  if (!active || !target || active.isHome || active.id === target.id) return null;
  const subtreeIds = collectTreeSubtreeIds(tree, active.id);
  if (subtreeIds.has(target.id)) return null;

  if (horizontalOffset >= HORIZONTAL_MOVE_THRESHOLD || (target.isHome && active.gameId)) {
    if (target.depth >= 7) return null;
    const children = orderedSiblings(tree, target.id).filter((document) => document.id !== active.id);
    return { parentId: target.id, position: children.length, mode: "inside" };
  }

  if (horizontalOffset <= -HORIZONTAL_MOVE_THRESHOLD) {
    return projectOutdentMove(tree, active.id);
  }

  if (target.parentId && subtreeIds.has(target.parentId)) return null;
  const targetSiblings = orderedSiblings(tree, target.parentId).filter((document) => document.id !== active.id);
  const sourceSiblings = orderedSiblings(tree, active.parentId);
  const sourceIndex = sourceSiblings.findIndex((document) => document.id === active.id);
  const targetIndex = Math.max(0, targetSiblings.findIndex((document) => document.id === target.id));
  const position = active.parentId === target.parentId && sourceIndex < targetIndex + 1
    ? targetIndex + 1
    : targetIndex;
  return { parentId: target.parentId, position, mode: "reorder" };
}

export function projectIndentMove(tree: FlatTreeDocument[], documentId: string): TreeMoveProjection | null {
  const active = tree.find((document) => document.id === documentId);
  if (!active || active.isHome || active.depth >= 7) return null;
  const siblings = orderedSiblings(tree, active.parentId);
  const currentIndex = siblings.findIndex((document) => document.id === active.id);
  const previousSibling = siblings[currentIndex - 1];
  if (!previousSibling) return null;
  const children = orderedSiblings(tree, previousSibling.id);
  return { parentId: previousSibling.id, position: children.length, mode: "inside" };
}

export function projectOutdentMove(tree: FlatTreeDocument[], documentId: string): TreeMoveProjection | null {
  const active = tree.find((document) => document.id === documentId);
  if (!active || active.isHome || !active.parentId) return null;
  const parent = tree.find((document) => document.id === active.parentId);
  if (!parent || parent.isHome) return null;
  const parentSiblings = orderedSiblings(tree, parent.parentId);
  const parentIndex = parentSiblings.findIndex((document) => document.id === parent.id);
  if (parentIndex < 0) return null;
  return { parentId: parent.parentId, position: parentIndex + 1, mode: "outdent" };
}

function orderedSiblings(tree: FlatTreeDocument[], parentId: string | null) {
  return tree
    .filter((document) => document.parentId === parentId)
    .sort((left, right) => left.position - right.position || left.id.localeCompare(right.id));
}

function collectTreeSubtreeIds(tree: FlatTreeDocument[], rootId: string) {
  const ids = new Set<string>();
  const queue = [rootId];
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (ids.has(id)) continue;
    ids.add(id);
    queue.push(...tree.filter((document) => document.parentId === id).map((document) => document.id));
  }
  return ids;
}

function findDeleteFallback(
  tree: FlatTreeDocument[],
  target: FlatTreeDocument,
  deletedIds: ReadonlySet<string>,
) {
  const parent = target.parentId ? tree.find((document) => document.id === target.parentId) : undefined;
  if (parent && !deletedIds.has(parent.id)) return parent;
  return tree.find((document) => document.isHome && !deletedIds.has(document.id));
}

function toggledValue(values: ReadonlySet<string>, value: string) {
  const next = new Set(values);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return next;
}

function withoutValue(values: ReadonlySet<string>, value: string) {
  if (!values.has(value)) return values as Set<string>;
  const next = new Set(values);
  next.delete(value);
  return next;
}
