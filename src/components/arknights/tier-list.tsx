"use client";

import { ExternalLink, Search } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import type { ArknightsCatalog } from "@/modules/arknights/catalog-types";
import { ARKNIGHTS_REFERENCE, getOperatorTier, tierBands } from "@/modules/arknights/reference";
import type { ArknightsAccountState } from "@/modules/arknights/state";
import { Choice, Empty, OperatorAvatar, Panel, professionNames } from "./primitives";

export function TierListPanel({ catalog, state }: { catalog: ArknightsCatalog; state: ArknightsAccountState }) {
  const [query, setQuery] = useState("");
  const [ownership, setOwnership] = useState("all");
  const [profession, setProfession] = useState("all");
  const [rarity, setRarity] = useState("6");
  const filtered = catalog.operators.filter((operator) =>
    `${operator.name} ${operator.englishName}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()) &&
    (ownership === "all" || (ownership === "owned" ? Boolean(state.roster[operator.id]) : !state.roster[operator.id])) &&
    (profession === "all" || operator.profession === profession) && (rarity === "all" || operator.rarity === Number(rarity)));
  const reference = ARKNIGHTS_REFERENCE.tier;
  return <Panel title="오퍼레이터 티어표" description={`로도스티스 ${reference.season.label} · ${reference.season.startDate} 시작 · ${ARKNIGHTS_REFERENCE.fetchedAt.slice(0, 10)} 수집`} action={<a href={reference.source} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-cyan-600 hover:underline dark:text-cyan-400">로도스티스 원본 <ExternalLink className="size-3" /></a>}>
    <div className="mb-5 rounded-xl border border-border/70 bg-muted/30 p-3 text-xs leading-relaxed text-muted-foreground">
      <p>직접 육성해 사용한 유저들의 10점 척도 투표 평균입니다. 원본의 OP · S · 1~5티어 · R.I.P 분류와 최소 {reference.minimumVotes}표 기준을 적용했습니다. 표본 부족은 낮은 티어를 뜻하지 않습니다.</p>
      <p className="mt-1">원본은 6성 {reference.operators.length}명을 평가합니다. 다른 희귀도와 미등재 오퍼레이터는 평가 없음으로 구분하며, 현재 보유·육성 상태는 내 계정 기준입니다. 평가는 수집 시점의 참고 자료로 실시간 갱신되지 않습니다.</p>
    </div>
    <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,1fr))]">
      <div className="relative self-end"><Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" /><Input aria-label="티어표 오퍼레이터 검색" placeholder="이름 · 영문명 검색" value={query} className="pl-9" onChange={(event) => setQuery(event.target.value)} /></div>
      <Choice label="티어표 보유 상태" value={ownership} onChange={setOwnership} options={[{ value: "all", label: "전체 오퍼레이터" }, { value: "owned", label: "보유 오퍼레이터" }, { value: "missing", label: "미보유 오퍼레이터" }]} />
      <Choice label="티어표 직군" value={profession} onChange={setProfession} options={[{ value: "all", label: "전체 직군" }, ...Object.entries(professionNames).map(([value, label]) => ({ value, label }))]} />
      <Choice label="티어표 희귀도" value={rarity} onChange={setRarity} options={[{ value: "all", label: "전체 희귀도" }, ...[6, 5, 4, 3, 2, 1].map((rank) => ({ value: String(rank), label: `${rank}★` }))]} />
    </div>
    <p className="mb-3 text-xs text-muted-foreground">검색 결과 {filtered.length}명</p>
    {filtered.length === 0 ? <Empty>조건에 맞는 오퍼레이터가 없습니다. 검색어나 필터를 조정하세요.</Empty> : <div className="space-y-4">{tierBands.map((band) => {
      const operators = filtered.filter((operator) => getOperatorTier(operator.id).band === band.key).sort((a, b) => (getOperatorTier(b.id).average ?? -1) - (getOperatorTier(a.id).average ?? -1) || a.name.localeCompare(b.name, "ko"));
      if (!operators.length) return null;
      return <section key={band.key} aria-label={`${band.label} 오퍼레이터`} className="overflow-hidden rounded-xl border border-border/70">
        <div className="flex flex-wrap items-center gap-2 border-b border-border/70 bg-muted/40 px-3 py-2.5"><h3 className="text-sm font-semibold">{band.label}</h3><Badge variant="secondary">{operators.length}명</Badge>{band.key === "UNVOTED" && <span className="text-xs text-muted-foreground">사용자 평가 {reference.minimumVotes}표 미만</span>}{band.key === "UNRATED" && <span className="text-xs text-muted-foreground">원본 평가 대상에 없음</span>}</div>
        <div className="grid grid-cols-2 gap-2 p-2 min-[480px]:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">{operators.map((operator) => {
          const rating = getOperatorTier(operator.id);
          const progress = state.roster[operator.id];
          return <article key={operator.id} aria-label={`${operator.name} · ${band.label}`} className="min-w-0 rounded-lg bg-muted/25 p-2.5">
            <div className="relative flex justify-center rounded-lg bg-gradient-to-br from-muted to-cyan-500/10"><OperatorAvatar operator={operator} className="size-20" />{progress && <Badge variant="secondary" className="absolute top-1 right-1 text-[9px]">보유</Badge>}</div>
            <p className="mt-2 truncate text-xs font-semibold" title={operator.name}>{operator.name}</p>
            <p className="mt-1 text-[10px] text-muted-foreground">{operator.rarity}★ · {professionNames[operator.profession]}</p>
            <p className="mt-2 text-xs tabular-nums">{rating.average !== null ? `${rating.average.toFixed(2)} / ${reference.season.scaleMax}점` : "평가 없음"}</p>
            {rating.average !== null && <p className="mt-0.5 text-[10px] text-muted-foreground">사용자 평가 {rating.playedCount}표</p>}
            <p className="mt-1 text-[10px] text-muted-foreground">{progress ? `내 육성 E${progress.elite} · Lv.${progress.level}` : "미보유"}</p>
          </article>;
        })}</div>
      </section>;
    })}</div>}
    <p className="mt-4 text-[11px] leading-relaxed text-muted-foreground">기준: OP 9.4점 이상 · S 8.6점 이상 · 1티어 8점 이상 · 2티어 7점 이상 · 3티어 6점 이상 · 4티어 5점 이상 · 5티어 4점 이상 · R.I.P 4점 미만.</p>
  </Panel>;
}
