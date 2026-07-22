"use client";

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ChevronRight, FileText, GripVertical, Loader2, Menu, MoreHorizontal, Plus } from "lucide-react";
import { useLinkStatus } from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { IntentPrefetchLink } from "@/components/intent-prefetch-link";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { knowledgeDocumentHref } from "@/modules/knowledge/paths";

export type KnowledgeTreeDocument = {
  id: string;
  gameId: string | null;
  parentId: string | null;
  title: string;
  icon: string | null;
  isHome: boolean;
  position: number;
};

type FlatTreeDocument = KnowledgeTreeDocument & { depth: number };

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
              <SheetDescription>페이지를 열거나 새 하위 페이지를 만듭니다.</SheetDescription>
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
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function createPage(parentId: string | null) {
    startTransition(async () => {
      const response = await fetch("/api/v1/knowledge/documents", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ gameId, parentId, title: "제목 없음" }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast.error(result.message ?? "페이지를 만들지 못했습니다.");
        return;
      }
      router.push(knowledgeDocumentHref(result.document));
      router.refresh();
      onNavigate?.();
    });
  }

  function handleDragEnd(event: DragEndEvent) {
    if (!event.over || event.active.id === event.over.id) return;
    const active = tree.find((document) => document.id === event.active.id);
    const target = tree.find((document) => document.id === event.over?.id);
    if (!active || !target || active.isHome) return;
    const targetSiblings = tree.filter(
      (document) => document.parentId === target.parentId && document.id !== active.id,
    );
    const sourceSiblings = tree.filter((document) => document.parentId === active.parentId);
    const sourceIndex = sourceSiblings.findIndex((document) => document.id === active.id);
    const targetIndex = Math.max(0, targetSiblings.findIndex((document) => document.id === target.id));
    const position = active.parentId === target.parentId && sourceIndex < targetIndex + 1
      ? targetIndex + 1
      : targetIndex;
    startTransition(async () => {
      const response = await fetch("/api/v1/knowledge/documents/reorder", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          documentId: active.id,
          parentId: target.parentId,
          position,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast.error(result.message ?? "페이지 순서를 바꾸지 못했습니다.");
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="mb-2 flex items-center justify-between gap-2 px-1">
        <p className="truncate text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">{label}</p>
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
        <DndContext id={dndId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={tree.map((document) => document.id)} strategy={verticalListSortingStrategy}>
            <nav className="space-y-0.5" aria-label={`${label} 페이지`}>
              {tree.map((document) => (
                <SortablePage
                  key={document.id}
                  document={document}
                  active={document.id === activeDocumentId}
                  pending={pending}
                  onCreateChild={() => createPage(document.id)}
                  onNavigate={onNavigate}
                />
              ))}
            </nav>
          </SortableContext>
        </DndContext>
      </ScrollArea>
    </div>
  );
}

function SortablePage({
  document,
  active,
  pending,
  onCreateChild,
  onNavigate,
}: {
  document: FlatTreeDocument;
  active: boolean;
  pending: boolean;
  onCreateChild: () => void;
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
          ? "border-primary/70 font-medium text-foreground"
          : "text-muted-foreground hover:bg-muted/50 hover:text-foreground",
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
      <button
        type="button"
        className={cn(
          "relative z-10 grid size-6 shrink-0 touch-none place-items-center text-muted-foreground opacity-0 group-hover:opacity-100 focus:opacity-100",
          document.isHome && "pointer-events-none",
        )}
        style={{ marginLeft: `${document.depth * 12}px` }}
        aria-label={`${document.title} 순서 변경`}
        disabled={document.isHome}
        {...attributes}
        {...listeners}
      >
        {document.depth > 0 ? <ChevronRight className="size-3" /> : <GripVertical className="size-3" />}
      </button>
      <span aria-hidden className="pointer-events-none flex min-w-0 flex-1 items-center gap-2 pe-1 text-sm">
        <span className="grid size-4 shrink-0 place-items-center text-sm">
          {document.icon || <FileText className="size-3.5 text-muted-foreground" />}
        </span>
        <span className="truncate">{document.title}</span>
      </span>
      {document.depth < 7 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              size="icon-xs"
              variant="ghost"
              className="relative z-10 me-1 opacity-0 group-hover:opacity-100 data-[state=open]:opacity-100"
              aria-label={`${document.title} 메뉴`}
            >
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem disabled={pending} onSelect={onCreateChild}>
              <Plus /> 하위 페이지 추가
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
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
