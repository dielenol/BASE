import { ArrowRight, BookOpen, Gamepad2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { GameLogo, gameLogoSurfaces } from "@/components/game-workspace-visuals";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { pageGuides } from "@/content/page-guides";
import { cn } from "@/lib/utils";
import { requirePageUser } from "@/modules/auth/page";
import { GAME_PROFILES } from "@/modules/game-hub/catalog";
import { listGameRecordCounts } from "@/modules/game-hub/repository";

export const metadata: Metadata = { title: "게임 허브" };

export default async function GamesPage() {
  const user = await requirePageUser();
  const counts = await listGameRecordCounts(user.id);
  return (
    <>
      <PageHeader eyebrow="게임 기록" title="게임 허브" description="게임별 장비, 편성, 진행 상황과 메모를 관리합니다." guide={pageGuides.games} actions={<Button variant="outline" asChild><Link href="/games/notebooks"><BookOpen />게임 노트북</Link></Button>} />
      <section className="relative mb-8 overflow-hidden rounded-2xl bg-foreground px-5 py-7 text-background sm:px-8 sm:py-9" aria-label="플레이 기록 안내">
        <Gamepad2 className="pointer-events-none absolute -right-8 -top-8 size-64 -rotate-12 opacity-[0.06]" aria-hidden="true" />
        <div className="relative grid gap-7 lg:grid-cols-[1.4fr_1fr] lg:items-end">
          <div>
            <p className="mb-4 font-mono text-[10px] uppercase tracking-[0.2em] opacity-60">플레이 기록</p>
            <h2 className="text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">다음 플레이에 필요한<br />장비와 메모</h2>
            <p className="mt-3 max-w-lg break-keep text-sm leading-6 opacity-70">장비 세팅, 편성, 진행 상황을 게임별로 저장합니다.<br className="hidden sm:block" /> 이어서 플레이할 때 이전 기록을 확인할 수 있습니다.</p>
          </div>
          <Link href="/games/workspaces/monster-hunter" className="group flex items-center gap-4 rounded-xl border border-background/20 bg-background/5 p-4 transition-colors hover:bg-background/10 focus-visible:outline-2 focus-visible:outline-offset-4">
            <GameLogo gameKey="monster-hunter" framed className="h-14 w-20" sizes="80px" />
            <div className="min-w-0 flex-1 break-keep"><p className="text-xs opacity-60">몬스터 헌터 와일즈</p><p className="mt-1 font-medium">건랜스 · 한손검 · 쌍검</p><p className="mt-1 text-xs leading-5 opacity-60">장비 세팅과 키마 운용 가이드 3종</p></div>
            <ArrowRight className="size-5 shrink-0 transition-transform group-hover:translate-x-1" />
          </Link>
        </div>
      </section>
      <div className="mb-4 flex items-end justify-between gap-3"><h2 className="text-lg font-semibold tracking-tight">내 게임 공간</h2><span className="font-mono text-xs text-muted-foreground">게임 6개</span></div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {GAME_PROFILES.map((game, index) => {
          const isFgo = game.key === "fate-grand-order";
          return (
            <Link key={game.key} href={`/games/workspaces/${game.key}`} className="group flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card transition-all hover:-translate-y-0.5 hover:border-foreground/30 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-4" aria-label={`${game.name} 전용 페이지`}>
              <div className={cn("relative flex h-40 items-center justify-center border-b px-6 pb-4 pt-10", gameLogoSurfaces[game.key])}>
                <p className="absolute left-5 top-4 font-mono text-[10px] tracking-[0.15em] opacity-65">{String(index + 1).padStart(2, "0")} / {isFgo ? "도감 · 육성 · 주회" : game.category}</p>
                <GameLogo gameKey={game.key} className="h-24 w-56 max-w-full" sizes="224px" />
                <ArrowRight className="absolute right-5 top-4 size-4 opacity-65 transition-transform group-hover:translate-x-1" />
              </div>
              <div className="flex flex-1 flex-col p-5"><p className="font-mono text-[9px] uppercase tracking-widest text-muted-foreground">{game.englishName}</p><h3 className="mt-1.5 text-lg font-semibold tracking-tight">{game.name}</h3><p className="mt-2 flex-1 text-sm leading-6 text-muted-foreground">{isFgo ? "서번트와 예장을 살펴보고, 내 칼데아의 육성 목표와 재료 주회를 계획합니다." : game.description}</p>
                <div className="mt-5 flex flex-wrap gap-1.5">{(isFgo ? ["서번트 · 예장 도감", "내 칼데아", "육성 · 주회"] : game.tables.slice(0, 3).map((table) => table.label)).map((label) => <Badge key={label} variant="secondary" className="font-normal">{label}</Badge>)}</div>
                <div className="mt-5 flex items-center justify-between gap-3 border-t pt-3 text-xs"><span className="text-muted-foreground">{isFgo ? "이전 파티 기록" : game.recordPlural} <span className="ml-1 font-medium tabular-nums text-foreground">{counts[game.key] ?? 0}</span></span><span className="font-medium">공간 열기</span></div>
              </div>
            </Link>
          );
        })}
      </div>
      <div className="mt-7 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed px-5 py-4 text-sm"><div className="flex items-center gap-3"><BookOpen className="size-5 text-muted-foreground" /><p>메모와 공략 문서는 <strong className="font-medium">게임 노트북</strong>에서 작성합니다.</p></div><Button variant="ghost" asChild><Link href="/games/notebooks">노트북 열기<ArrowRight /></Link></Button></div>
    </>
  );
}
