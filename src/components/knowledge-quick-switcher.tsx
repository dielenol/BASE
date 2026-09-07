"use client";

import { FileText, Search, Star } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { KnowledgeIcon } from "@/components/knowledge-icon";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@/components/ui/command";
import { cn } from "@/lib/utils";
import { flattenTree, type KnowledgeTreeDocument } from "@/modules/knowledge/tree";
import { knowledgeDocumentHref } from "@/modules/knowledge/paths";

const RECENT_STORAGE_KEY = "life-os:knowledge-recent";
const FAVORITES_STORAGE_KEY = "life-os:knowledge-favorites";

export function KnowledgeQuickSwitcher({
  documents,
  activeDocumentId,
}: {
  documents: KnowledgeTreeDocument[];
  activeDocumentId: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(() => new Set());
  const tree = useMemo(() => flattenTree(documents), [documents]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const documentIds = new Set(documents.map((document) => document.id));
      const storedRecent = readStoredIds(RECENT_STORAGE_KEY).filter((id) => documentIds.has(id));
      const nextRecent = [activeDocumentId, ...storedRecent.filter((id) => id !== activeDocumentId)].slice(0, 8);
      const storedFavorites = readStoredIds(FAVORITES_STORAGE_KEY).filter((id) => documentIds.has(id));
      setRecentIds(nextRecent);
      setFavoriteIds(new Set(storedFavorites));
      localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(nextRecent));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [activeDocumentId, documents]);

  useEffect(() => {
    const openSwitcher = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", openSwitcher);
    return () => window.removeEventListener("keydown", openSwitcher);
  }, []);

  function navigate(document: KnowledgeTreeDocument) {
    setOpen(false);
    router.push(knowledgeDocumentHref(document));
  }

  function toggleFavorite() {
    setFavoriteIds((current) => {
      const next = new Set(current);
      if (next.has(activeDocumentId)) next.delete(activeDocumentId);
      else next.add(activeDocumentId);
      localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify([...next]));
      return next;
    });
  }

  const favorites = tree.filter((document) => favoriteIds.has(document.id));
  const recent = recentIds
    .map((id) => tree.find((document) => document.id === id))
    .filter((document): document is (typeof tree)[number] => document !== undefined)
    .filter((document) => !favoriteIds.has(document.id));
  const groupedIds = new Set([...favorites, ...recent].map((document) => document.id));
  const remaining = tree.filter((document) => !groupedIds.has(document.id));

  return (
    <div className="flex shrink-0 items-center gap-1">
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        onClick={toggleFavorite}
        aria-label={favoriteIds.has(activeDocumentId) ? "즐겨찾기 해제" : "즐겨찾기 추가"}
        title="이 기기에서 즐겨찾기"
      >
        <Star className={cn(favoriteIds.has(activeDocumentId) && "fill-current text-amber-500")} />
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
        aria-label="페이지 찾기"
      >
        <Search /> <span className="hidden sm:inline">페이지 찾기</span>
        <kbd className="hidden text-[10px] text-muted-foreground md:inline">⌘K</kbd>
      </Button>
      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        title="페이지 찾기"
        description="현재 노트북의 페이지를 검색하고 이동합니다."
      >
        <Command>
          <CommandInput placeholder="페이지 이름 검색" autoFocus />
          <CommandList>
            <CommandEmpty>일치하는 페이지가 없습니다.</CommandEmpty>
            {favorites.length > 0 && (
              <CommandGroup heading="즐겨찾기">
                {favorites.map((document) => (
                  <PageCommandItem key={`favorite-${document.id}`} document={document} activeDocumentId={activeDocumentId} onSelect={() => navigate(document)} />
                ))}
              </CommandGroup>
            )}
            {recent.length > 0 && (
              <CommandGroup heading="최근 방문">
                {recent.map((document) => (
                  <PageCommandItem key={`recent-${document.id}`} document={document} activeDocumentId={activeDocumentId} onSelect={() => navigate(document)} />
                ))}
              </CommandGroup>
            )}
            {remaining.length > 0 && (
              <CommandGroup heading="모든 페이지">
                {remaining.map((document) => (
                  <PageCommandItem key={`all-${document.id}`} document={document} activeDocumentId={activeDocumentId} onSelect={() => navigate(document)} />
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </CommandDialog>
    </div>
  );
}

function PageCommandItem({
  document,
  activeDocumentId,
  onSelect,
}: {
  document: ReturnType<typeof flattenTree>[number];
  activeDocumentId: string;
  onSelect: () => void;
}) {
  return (
    <CommandItem value={`${document.title} ${document.id}`} onSelect={onSelect}>
      <span className="grid size-5 shrink-0 place-items-center">
        <KnowledgeIcon
          assetId={document.iconAssetId}
          text={document.icon}
          fallback={<FileText className="size-4" />}
          className="size-5 rounded-sm"
        />
      </span>
      <span className="truncate" style={{ paddingLeft: `${document.depth * 8}px` }}>{document.title}</span>
      {document.id === activeDocumentId && <CommandShortcut>현재</CommandShortcut>}
    </CommandItem>
  );
}

function readStoredIds(key: string) {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}
