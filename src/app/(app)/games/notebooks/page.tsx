import { ArrowRight, BookOpenText, Gamepad2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { EmptyState } from "@/components/empty-state";
import { KnowledgeGameManager } from "@/components/knowledge-game-manager";
import { KnowledgeIcon } from "@/components/knowledge-icon";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { pageGuides } from "@/content/page-guides";
import { requirePageUser } from "@/modules/auth/page";
import { listArchivedGames, listGamesWithStats } from "@/modules/knowledge/repository";

export const metadata: Metadata = { title: "게임 노트북" };

export default async function GameNotebooksPage() {
  const user = await requirePageUser();
  const [games, archivedGames] = await Promise.all([
    listGamesWithStats(user.id),
    listArchivedGames(user.id),
  ]);
  const dateFormatter = new Intl.DateTimeFormat("ko-KR", {
    dateStyle: "medium",
    timeZone: user.timeZone,
  });

  return (
    <>
      <PageHeader
        eyebrow="Game notebooks"
        title="게임 노트북"
        description="게임마다 메인 페이지와 하위 페이지를 갖는 나만의 게임 노트북입니다."
        guide={pageGuides.gameNotebooks}
        actions={(
          <>
            <Button asChild variant="outline"><Link href="/games">게임 허브</Link></Button>
            <KnowledgeGameManager games={games} archivedGames={archivedGames} />
          </>
        )}
      />
      {games.length === 0 ? (
        <EmptyState
          icon={Gamepad2}
          title="첫 게임 노트북을 만들어보세요"
          description="게임을 추가하면 바로 메모를 시작할 수 있는 메인 페이지가 함께 생깁니다."
        />
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {games.map((game) => (
            <Card key={game.id} className="group overflow-hidden p-0 transition-transform hover:-translate-y-0.5">
              <Link href={`/games/${game.id}`} className="flex h-full flex-col">
                <div className="relative aspect-[16/7] overflow-hidden bg-gradient-to-br from-secondary via-muted to-card">
                  {game.coverAssetId ? (
                    // eslint-disable-next-line @next/next/no-img-element -- private authenticated asset route
                    <img
                      src={`/api/v1/knowledge/assets/${game.coverAssetId}`}
                      alt=""
                      className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                      style={{ objectPosition: `center ${game.coverPosition}%` }}
                    />
                  ) : (
                    <div className="grid size-full place-items-center text-5xl">
                      <KnowledgeIcon
                        assetId={game.iconAssetId}
                        text={game.icon}
                        fallback="🎮"
                        className="size-24 rounded-2xl"
                      />
                    </div>
                  )}
                </div>
                <CardHeader>
                  <div className="flex items-start justify-between gap-3">
                    <div className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl border bg-background text-2xl shadow-sm">
                      <KnowledgeIcon
                        assetId={game.iconAssetId}
                        text={game.icon}
                        fallback="🎮"
                        className="size-full"
                      />
                    </div>
                    <Badge variant="outline"><BookOpenText /> {game.pageCount}페이지</Badge>
                  </div>
                  <CardTitle className="pt-2">{game.name}</CardTitle>
                  <CardDescription className="line-clamp-2 min-h-10">{game.description || "게임 플레이와 공략, 서버 메모를 자유롭게 기록하세요."}</CardDescription>
                </CardHeader>
                <CardContent className="mt-auto flex items-center justify-between pb-5 text-xs text-muted-foreground">
                  <span>최근 수정 {dateFormatter.format(game.lastModifiedAt)}</span>
                  <span className="flex items-center gap-1 font-medium text-foreground">열기 <ArrowRight className="size-3.5" /></span>
                </CardContent>
              </Link>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
