import { ArrowLeft, ChevronRight, Gamepad2, Library } from "lucide-react";
import Link from "next/link";

import { KnowledgeEditorLoader } from "@/components/knowledge-editor-loader";
import { KnowledgeIcon } from "@/components/knowledge-icon";
import { KnowledgePageTree } from "@/components/knowledge-page-tree";
import { KnowledgeQuickSwitcher } from "@/components/knowledge-quick-switcher";
import { RelatedKnowledge } from "@/components/related-knowledge";
import { Button } from "@/components/ui/button";
import { getGameProfile } from "@/modules/game-hub/catalog";
import type { KnowledgePageBodyV1 } from "@/modules/knowledge/domain";
import { knowledgeDocumentHref } from "@/modules/knowledge/paths";

type WorkspaceDocument = {
  id: string;
  gameId: string | null;
  parentId: string | null;
  title: string;
  icon: string | null;
  iconAssetId: string | null;
  coverAssetId: string | null;
  coverPosition: number;
  isHome: boolean;
  position: number;
  body: KnowledgePageBodyV1;
  updatedAt: Date;
};

type TreeDocument = Pick<
  WorkspaceDocument,
  | "id"
  | "gameId"
  | "parentId"
  | "title"
  | "icon"
  | "iconAssetId"
  | "isHome"
  | "position"
  | "updatedAt"
>;

export function KnowledgeWorkspace({
  document,
  game,
  tree,
  breadcrumbs,
  customEmojis,
}: {
  document: WorkspaceDocument;
  game: { id: string; name: string; icon: string | null; iconAssetId: string | null; metadata?: Record<string, unknown> } | null;
  tree: TreeDocument[];
  breadcrumbs: Array<{
    id: string;
    title: string;
    icon: string | null;
    iconAssetId: string | null;
  }>;
  customEmojis: Array<{ id: string; name: string; assetId: string }>;
}) {
  const label = game?.name ?? "일반 문서";
  const workspaceKey = game?.metadata?.gameWorkspaceKey;
  const workspaceProfile = typeof workspaceKey === "string" ? getGameProfile(workspaceKey) : undefined;
  const serializedTree = tree.map((item) => ({
    ...item,
    updatedAt: item.updatedAt.toISOString(),
  }));
  return (
    <>
      {workspaceProfile && (
        <Button asChild variant="outline" size="sm" className="mb-4">
          <Link href={`/games/workspaces/${workspaceProfile.key}`}><ArrowLeft />{workspaceProfile.name} 전용 페이지</Link>
        </Button>
      )}
    <div className="lg:grid lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-6">
      <div className="lg:sticky lg:top-8 lg:h-[calc(100dvh-4rem)]">
        <KnowledgePageTree
          documents={serializedTree}
          activeDocumentId={document.id}
          gameId={document.gameId}
          label={label}
        />
      </div>
      <main className="min-w-0">
        <div className="mb-3 flex min-w-0 items-center gap-2">
          <nav className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto text-xs text-muted-foreground" aria-label="문서 경로">
            <Link href={game ? "/games/notebooks" : "/knowledge"} className="flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 hover:bg-muted hover:text-foreground">
              {game ? <Gamepad2 className="size-3.5" /> : <Library className="size-3.5" />}
              {game ? "게임 노트북" : "지식"}
            </Link>
            {game && (
              <>
                <ChevronRight className="size-3 shrink-0" />
                <Link href={`/games/${game.id}`} className="flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 hover:bg-muted hover:text-foreground">
                  <KnowledgeIcon
                    assetId={game.iconAssetId}
                    text={game.icon}
                    className="size-3.5 rounded-sm"
                  />
                  {game.name}
                </Link>
              </>
            )}
            {breadcrumbs.map((item) => (
              <span key={item.id} className="contents">
                <ChevronRight className="size-3 shrink-0" />
                <Link
                  href={knowledgeDocumentHref({ id: item.id, gameId: document.gameId })}
                  className="flex max-w-48 shrink-0 items-center gap-1 truncate rounded-md px-1.5 py-1 last:text-foreground hover:bg-muted hover:text-foreground"
                >
                  <KnowledgeIcon
                    assetId={item.iconAssetId}
                    text={item.icon}
                    className="size-3.5 rounded-sm"
                  />
                  <span className="truncate">{item.title}</span>
                </Link>
              </span>
            ))}
          </nav>
          <KnowledgeQuickSwitcher documents={serializedTree} activeDocumentId={document.id} />
        </div>
        <div className="mx-auto max-w-4xl px-4 py-3 sm:px-8 sm:py-5">
          <RelatedKnowledge entityType="document" entityId={document.id} />
          <KnowledgeEditorLoader
            key={document.id}
            document={{
              id: document.id,
              gameId: document.gameId,
              parentId: document.parentId,
              title: document.title,
              icon: document.icon,
              iconAssetId: document.iconAssetId,
              coverAssetId: document.coverAssetId,
              coverPosition: document.coverPosition,
              isHome: document.isHome,
              body: document.body,
              updatedAt: document.updatedAt.toISOString(),
            }}
            customEmojis={customEmojis}
            onDeletedHref={game ? `/games/${game.id}` : "/knowledge"}
          />
        </div>
      </main>
    </div>
    </>
  );
}
