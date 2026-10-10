import { ArrowRight, BookOpen, Gamepad2, Swords } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { gameAccents, gameIcons } from "@/components/game-workspace-visuals";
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
      <PageHeader eyebrow="Game spaces" title="게임 허브" description="사냥 준비부터 정착지 운영까지, 내 플레이에 맞춘 여섯 개의 공간." guide={pageGuides.games} actions={<Button variant="outline" asChild><Link href="/games/notebooks"><BookOpen />게임 노트북</Link></Button>} />
      <section className="relative mb-8 overflow-hidden rounded-2xl bg-foreground px-5 py-7 text-background sm:px-8 sm:py-9" aria-label="게임 공간 소개">
        <Gamepad2 className="pointer-events-none absolute -right-8 -top-8 size-64 -rotate-12 opacity-[0.06]" aria-hidden="true" />
        <div className="relative grid gap-7 lg:grid-cols-[1.4fr_1fr] lg:items-end">
          <div>
            <p className="mb-4 font-mono text-[10px] uppercase tracking-[0.2em] opacity-60">Your next session, ready.</p>
            <h2 className="text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">다음 플레이를<br />더 가볍게 시작하세요.</h2>
            <p className="mt-3 max-w-lg text-sm leading-6 opacity-70">맞춰둔 장비, 성공한 편성, 이어갈 이야기.<br className="hidden sm:block" /> 게임마다 필요한 방식으로 기록하고 다시 꺼내보세요.</p>
          </div>
          <Link href="/games/workspaces/monster-hunter" className="group flex items-center gap-4 rounded-xl border border-background/20 bg-background/5 p-4 transition-colors hover:bg-background/10 focus-visible:outline-2 focus-visible:outline-offset-4">
            <Swords className="size-8 shrink-0 opacity-80" />
            <div className="min-w-0 flex-1"><p className="text-xs opacity-60">바로 살펴보기 · 와일즈</p><p className="mt-1 font-medium">건랜스 · 한손검 · 쌍검</p><p className="mt-1 text-xs leading-5 opacity-60">장비 세팅과 키마 운용 가이드 3종</p></div>
            <ArrowRight className="size-5 shrink-0 transition-transform group-hover:translate-x-1" />
          </Link>
        </div>
      </section>
      <div className="mb-4 flex items-end justify-between gap-3"><h2 className="text-lg font-semibold tracking-tight">내 게임 공간</h2><span className="font-mono text-xs text-muted-foreground">06 SPACES</span></div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {GAME_PROFILES.map((game, index) => {
          const Icon = gameIcons[game.key];
          const accent = gameAccents[game.accent];
          return (
            <Link key={game.key} href={`/games/workspaces/${game.key}`} className="group flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card transition-all hover:-translate-y-0.5 hover:border-foreground/30 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-4" aria-label={`${game.name} 전용 페이지`}>
              <div className={cn("relative flex h-28 items-center justify-between overflow-hidden border-b px-6", accent.surface, accent.border)}>
                <div className={cn("relative z-10", accent.text)}><p className="mb-2 font-mono text-[10px] tracking-[0.15em]">{String(index + 1).padStart(2, "0")} / {game.category}</p><Icon className="size-8" /></div>
                <Icon className={cn("absolute -right-2 top-2 size-28 -rotate-12 opacity-[0.08] transition-transform group-hover:rotate-0", accent.text)} aria-hidden="true" />
                <ArrowRight className={cn("relative size-5 transition-transform group-hover:translate-x-1", accent.text)} />
              </div>
              <div className="flex flex-1 flex-col p-5"><p className="font-mono text-[9px] uppercase tracking-widest text-muted-foreground">{game.englishName}</p><h3 className="mt-1.5 text-lg font-semibold tracking-tight">{game.name}</h3><p className="mt-2 flex-1 text-sm leading-6 text-muted-foreground">{game.description}</p>
                <div className="mt-5 flex flex-wrap gap-1.5">{game.tables.slice(0, 3).map((table) => <Badge key={table.key} variant="secondary" className="font-normal">{table.label}</Badge>)}</div>
                <div className="mt-5 flex items-center justify-between gap-3 border-t pt-3 text-xs"><span className="text-muted-foreground">{game.recordPlural} <span className="ml-1 font-medium tabular-nums text-foreground">{counts[game.key] ?? 0}</span></span><span className="font-medium">공간 열기</span></div>
              </div>
            </Link>
          );
        })}
      </div>
      <div className="mt-7 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed px-5 py-4 text-sm"><div className="flex items-center gap-3"><BookOpen className="size-5 text-muted-foreground" /><p>자유로운 메모와 공략 문서는 <strong className="font-medium">게임 노트북</strong>에 모아두세요.</p></div><Button variant="ghost" asChild><Link href="/games/notebooks">노트북 열기<ArrowRight /></Link></Button></div>
    </>
  );
}
