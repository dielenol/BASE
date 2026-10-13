import { Clock3, FileText, Search, Trash2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { EmptyState } from "@/components/empty-state";
import { KnowledgeHubActions, KnowledgeHubToolbar } from "@/components/knowledge-hub-toolbar";
import { KnowledgeIcon } from "@/components/knowledge-icon";
import { KnowledgeRestoreButton } from "@/components/knowledge-restore-button";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { pageGuides } from "@/content/page-guides";
import { requirePageUser } from "@/modules/auth/page";
import { knowledgeDocumentHref } from "@/modules/knowledge/paths";
import { listKnowledge } from "@/modules/knowledge/repository";
import { knowledgeQuerySchema } from "@/modules/knowledge/schemas";

export const metadata: Metadata = { title: "지식" };

export default async function KnowledgePage({ searchParams }: PageProps<"/knowledge">) {
  const user = await requirePageUser();
  const params = await searchParams;
  const parsed = knowledgeQuerySchema.safeParse({
    cursor: typeof params.cursor === "string" ? params.cursor : undefined,
    q: typeof params.q === "string" ? params.q : undefined,
    gameId: typeof params.gameId === "string" ? params.gameId : undefined,
    scope: typeof params.scope === "string" ? params.scope : undefined,
    trash: typeof params.trash === "string" ? params.trash : undefined,
  });
  const { q: query, gameId, scope, trash, cursor } = parsed.success
    ? parsed.data
    : { q: undefined, gameId: undefined, scope: "all" as const, trash: false };
  const knowledge = await listKnowledge(user.id, { query, gameId, scope, trash }, { plainText: "preview", pageSize: 30, cursor });
  const dateFormatter = new Intl.DateTimeFormat("ko-KR", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: user.timeZone,
  });

  return (
    <>
      <PageHeader
        eyebrow="Document hub"
        title={trash ? "지식 휴지통" : "지식"}
        description={trash
          ? "삭제한 일반 메모와 게임 문서를 다시 복원할 수 있습니다."
          : "일반 메모와 모든 게임 페이지를 한 번에 만들고 검색하는 문서 허브입니다."}
        guide={pageGuides.knowledge}
        actions={<KnowledgeHubActions trash={trash} />}
      />
      <KnowledgeHubToolbar
        key={JSON.stringify([query, gameId, scope, trash])}
        games={knowledge.games}
        initialQuery={query}
        initialGameId={gameId}
        initialScope={scope}
        trash={trash}
      />
      <div className="mt-6 flex items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-lg font-semibold">{query ? "검색 결과" : trash ? "삭제된 문서" : "최근 수정 문서"}</h2>
          <p className="text-xs text-muted-foreground">{knowledge.documents.length}개의 문서</p>
        </div>
      </div>
      {knowledge.documents.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            icon={trash ? Trash2 : query ? Search : FileText}
            title={trash ? "휴지통이 비어 있습니다" : query ? "일치하는 문서가 없습니다" : "첫 페이지를 만들어보세요"}
            description={trash ? "삭제한 문서가 여기에 표시됩니다." : query ? "검색어나 필터를 바꿔보세요." : "새 페이지 버튼으로 일반 메모를 바로 시작할 수 있습니다."}
          />
        </div>
      ) : (
        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {knowledge.documents.map((document) => (
            <Card key={document.id} className="py-0">
              <CardContent className="flex min-h-32 flex-col p-4">
                <div className="flex items-start justify-between gap-3">
                  <Link href={trash ? "/knowledge?trash=1" : knowledgeDocumentHref(document)} className="min-w-0 flex-1">
                    <div className="mb-2 flex items-center gap-2">
                      <span className="grid size-8 shrink-0 place-items-center overflow-hidden rounded-lg bg-muted text-lg">
                        <KnowledgeIcon
                          assetId={document.iconAssetId}
                          text={document.icon}
                          fallback="📄"
                          className="size-full"
                        />
                      </span>
                      {document.game ? (
                        <Badge variant="outline">
                          <KnowledgeIcon
                            assetId={document.game.iconAssetId}
                            text={document.game.icon}
                            fallback="🎮"
                            className="size-3.5 rounded-sm"
                          />
                          {document.game.name}
                        </Badge>
                      ) : <Badge variant="secondary">일반</Badge>}
                    </div>
                    <h3 className="truncate font-medium hover:underline">{document.title}</h3>
                    <p className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">{document.plainText || "아직 작성된 내용이 없습니다."}</p>
                  </Link>
                  {trash && <KnowledgeRestoreButton documentId={document.id} />}
                </div>
                <p className="mt-auto flex items-center gap-1 pt-3 text-[11px] text-muted-foreground"><Clock3 className="size-3" /> {dateFormatter.format(document.updatedAt)}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      {knowledge.nextCursor && <div className="mt-6 flex justify-end"><Button variant="outline" asChild><Link href={`/knowledge?${new URLSearchParams({ ...(query ? { q: query } : {}), ...(gameId ? { gameId } : {}), scope, ...(trash ? { trash: "1" } : {}), cursor: knowledge.nextCursor })}`}>다음 문서</Link></Button></div>}
    </>
  );
}
