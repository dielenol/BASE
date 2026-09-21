"use client";

import { FileText, RefreshCw, Search, Star } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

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
import { requestJson } from "@/lib/client-request";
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
  const [favoritesLoaded, setFavoritesLoaded] = useState(false);
  const [favoritesError, setFavoritesError] = useState(false);
  const [retryFavorites, setRetryFavorites] = useState(0);
  const favoriteRequest = useRef(0);
  const favoriteMutation = useRef(false);
  const [savingFavorite, startFavoriteTransition] = useTransition();
  const tree = useMemo(() => flattenTree(documents), [documents]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const documentIds = new Set(documents.map((document) => document.id));
      const storedRecent = readStoredIds(RECENT_STORAGE_KEY).filter((id) => documentIds.has(id));
      const nextRecent = [activeDocumentId, ...storedRecent.filter((id) => id !== activeDocumentId)].slice(0, 8);
      setRecentIds(nextRecent);
      try { localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(nextRecent)); } catch { /* Optional browser history. */ }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [activeDocumentId, documents]);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      if (favoriteMutation.current) return;
      const requestId = ++favoriteRequest.current;
      try {
        const result = await requestJson<{ userId: string; documentIds: string[] }>("/api/v1/knowledge/favorites", { signal: controller.signal });
        let ids = result.documentIds;
        const migrationKey = `${FAVORITES_STORAGE_KEY}:migrated:${result.userId}`;
        let migrated = true;
        try { migrated = localStorage.getItem(migrationKey) === "1"; } catch { /* Server state remains available. */ }
        if (!migrated) {
          const legacy = readStoredIds(FAVORITES_STORAGE_KEY).filter((id) => /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)).slice(0, 500);
          if (legacy.length) {
            const imported = await requestJson<{ documentIds: string[] }>("/api/v1/knowledge/favorites", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ documentIds: legacy }), signal: controller.signal });
            ids = imported.documentIds;
          }
          try { localStorage.setItem(migrationKey, "1"); } catch { /* Import is idempotent. */ }
        }
        if (!controller.signal.aborted && requestId === favoriteRequest.current) { setFavoriteIds(new Set(ids)); setFavoritesLoaded(true); setFavoritesError(false); }
      } catch { if (!controller.signal.aborted && requestId === favoriteRequest.current) setFavoritesError(true); }
    }
    void load();
    window.addEventListener("focus", load);
    return () => { controller.abort(); window.removeEventListener("focus", load); };
  }, [activeDocumentId, retryFavorites]);

  useEffect(() => {
    const openSwitcher = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === "k") {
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
    favoriteMutation.current = true;
    const requestId = ++favoriteRequest.current;
    startFavoriteTransition(async () => {
      try {
        const result = await requestJson<{ documentIds: string[] }>("/api/v1/knowledge/favorites", {
          method: "PUT", headers: { "content-type": "application/json" },
          body: JSON.stringify({ documentId: activeDocumentId, favorite: !favoriteIds.has(activeDocumentId) }),
        }, "즐겨찾기를 저장하지 못했습니다.");
        if (requestId === favoriteRequest.current) setFavoriteIds(new Set(result.documentIds));
      } catch (error) { toast.error(error instanceof Error ? error.message : "즐겨찾기를 저장하지 못했습니다."); }
      finally { favoriteMutation.current = false; }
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
      {favoritesError && <Button variant="ghost" size="icon-sm" aria-label="즐겨찾기 다시 연결" onClick={() => setRetryFavorites((value) => value + 1)}><RefreshCw /></Button>}
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        onClick={toggleFavorite}
        disabled={!favoritesLoaded || savingFavorite}
        aria-label={favoriteIds.has(activeDocumentId) ? "즐겨찾기 해제" : "즐겨찾기 추가"}
        title={favoritesLoaded ? "모든 기기에서 즐겨찾기" : "즐겨찾기 연결 확인 중"}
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
        <kbd className="hidden text-[10px] text-muted-foreground md:inline">⌘⇧K</kbd>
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
