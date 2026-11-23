"use client";

import { ExternalLink } from "lucide-react";
import { useId, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import type { WuwaCatalog, WuwaCharacter } from "@/modules/wuthering-waves/catalog-types";
import { getWuwaEchoGuide, WUWA_GUIDES_CHECKED_AT, WUWA_GUIDES_SOURCE, type WuwaEchoGuide } from "@/modules/wuthering-waves/echo-guides";
import { WuwaChoice, WuwaEmpty, WuwaIcon, WuwaPanel } from "./primitives";

export interface GuidePanelProps {
  catalog: WuwaCatalog;
  characterId?: string;
  onChooseCharacter?: (id: string) => void;
}

function CharacterGuide({ catalog, character, guide }: { catalog: WuwaCatalog; character: WuwaCharacter; guide: WuwaEchoGuide }) {
  const [presetId, setPresetId] = useState(guide.presets[0]?.id ?? "");
  const preset = guide.presets.find(({ id }) => id === presetId) ?? guide.presets[0];
  if (!preset || guide.status !== "verified") return <WuwaEmpty>이 공명자의 추천은 아직 검증하지 않았습니다. 도감 정보와 원문을 확인하세요.</WuwaEmpty>;
  return <article data-wuwa-guide="true" data-guide-character={character.id} data-guide-preset={preset.id} aria-label={`${character.name} 에코 가이드`} className="min-w-0 space-y-5">
    <div className="flex min-w-0 items-center gap-3"><WuwaIcon entity={character} size={80} className="size-16 rounded-xl bg-muted" /><div className="min-w-0 space-y-1"><h3 className="break-words text-lg font-semibold">{character.name}</h3><p className="break-words text-xs text-muted-foreground">{guide.englishName} · {guide.role}</p><Badge variant="secondary">출처 확인</Badge></div></div>
    <WuwaChoice label="추천 세팅" value={preset.id} onChange={setPresetId} options={guide.presets.map(({ id, label }) => ({ value: id, label }))} />
    <p className="break-words text-sm leading-relaxed">{preset.explanation}</p>
    <section className="min-w-0 space-y-2" data-guide-section="sets" aria-label="추천 소나타"><h4 className="text-sm font-semibold">추천 소나타</h4><div className="grid min-w-0 gap-2 lg:grid-cols-2">{preset.sets.map(({ sonataId, pieces }) => {
      const sonata = catalog.sonatas.find(({ id }) => id === sonataId);
      return sonata ? <div key={sonataId} className="min-w-0 rounded-xl border p-3"><div className="flex min-w-0 items-center gap-2"><WuwaIcon entity={sonata} size={40} className="size-10" /><p className="min-w-0 break-words text-sm font-medium">{sonata.name} · {pieces}세트</p></div><div className="mt-2 space-y-1">{sonata.effects.filter((effect) => effect.pieces <= pieces).map((effect) => <p key={effect.pieces} className="break-words text-xs leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">{effect.pieces}세트 · {effect.description}</p>)}</div></div> : <WuwaEmpty key={sonataId}>추천 소나타의 도감 정보가 없습니다.</WuwaEmpty>;
    })}</div></section>
    <section className="min-w-0 space-y-2" data-guide-section="main-echoes" aria-label="추천 메인 에코"><h4 className="text-sm font-semibold">메인 에코</h4><div className="grid min-w-0 gap-2 sm:grid-cols-2">{preset.mainEchoIds.map((echoId) => {
      const echo = catalog.echoes.find(({ id }) => id === echoId);
      return echo ? <div key={echoId} className="flex min-w-0 items-center gap-2 rounded-xl bg-muted/50 p-3"><WuwaIcon entity={echo} size={48} className="size-12" /><div className="min-w-0"><p className="break-words text-sm font-medium">{echo.name}</p><p className="text-xs text-muted-foreground">COST {echo.cost} · 메인 슬롯</p></div></div> : <WuwaEmpty key={echoId}>추천 메인 에코의 도감 정보가 없습니다.</WuwaEmpty>;
    })}</div><p className="text-xs leading-relaxed text-muted-foreground">메인 에코는 어빌리티를 사용하는 슬롯입니다. 3 COST 에코를 메인으로 선택해도 아래 구성의 4 COST 주옵션은 별도로 챙깁니다.</p></section>
    <section className="min-w-0 space-y-2" data-guide-section="main-stats" aria-label="COST별 추천 주옵션"><h4 className="text-sm font-semibold">주옵션 · {preset.slots.map(({ cost }) => cost).join(" / ")} · 총 COST {preset.slots.reduce((sum, { cost }) => sum + cost, 0)}</h4><div className="grid min-w-0 gap-2 sm:grid-cols-2 lg:grid-cols-5">{preset.slots.map(({ cost, stat }, index) => <div key={index} className="min-w-0 rounded-xl border p-3"><p className="text-xs text-muted-foreground">슬롯 {index + 1} · COST {cost}</p><p className="mt-1 break-words text-sm font-medium">{stat}</p></div>)}</div></section>
    <section className="min-w-0 space-y-2" data-guide-section="substats" aria-label="부옵션 우선순위"><h4 className="text-sm font-semibold">부옵션 우선순위</h4><ol className="space-y-2">{preset.substats.map((stat, index) => <li key={index} className="flex min-w-0 items-start gap-2 text-sm"><span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-xs tabular-nums">{index + 1}</span><span className="min-w-0 break-words">{stat}</span></li>)}</ol><p className="text-xs leading-relaxed text-muted-foreground">같은 줄의 =는 비슷한 우선순위, ≥는 근소한 우위입니다. 공명 효율 요구량은 무기·돌파·파티·사이클에 따라 달라집니다.</p></section>
    <section className="min-w-0 space-y-2" data-guide-section="tips" aria-label="운용과 파밍 참고"><h4 className="text-sm font-semibold">운용·파밍 참고</h4><ul className="list-disc space-y-2 pl-4 text-sm leading-relaxed">{preset.tips.map((tip) => <li key={tip} className="break-words [overflow-wrap:anywhere]">{tip}</li>)}</ul></section>
    <footer className="min-w-0 space-y-2 border-t pt-3"><p className="break-words text-xs leading-relaxed text-muted-foreground">{guide.source.publisher}의 공명자별 빌드·에코·스탯 안내를 바탕으로 작성한 한국어 요약 · 확인 {guide.source.checkedAt}. 기본 투자 가정은 5성 0돌, 4성·배포 캐릭터 풀돌이며 별도 조건은 위에 표시합니다. 추천은 이 날짜의 스냅샷입니다.</p><Button asChild variant="link" size="content" className="px-0"><a href={guide.source.url} target="_blank" rel="noopener noreferrer">{character.name} 가이드 원문<ExternalLink className="size-3.5" /></a></Button></footer>
  </article>;
}

export function GuidePanel({ catalog, characterId, onChooseCharacter }: GuidePanelProps) {
  const [internalId, setInternalId] = useState(catalog.characters[0]?.id ?? "");
  const fieldId = useId();
  const selectedId = characterId ?? (internalId || catalog.characters[0]?.id);
  const character = catalog.characters.find(({ id }) => id === selectedId);
  const guide = character && getWuwaEchoGuide(character.id);
  const covered = catalog.characters.filter(({ id }) => getWuwaEchoGuide(id)?.status === "verified").length;
  return <WuwaPanel title="공명자별 에코 가이드" description={`도감 ${catalog.characters.length}명 중 ${covered}명 추천 · 확인 ${WUWA_GUIDES_CHECKED_AT}. 캐릭터와 역할에 맞는 세트·메인 에코·주옵션·부옵션을 확인하세요.`}>
    <div className="min-w-0 space-y-5"><div className="min-w-0 space-y-1.5"><Label htmlFor={fieldId} className="text-xs text-muted-foreground">가이드 공명자</Label><SearchableSelect id={fieldId} ariaLabel="가이드 공명자" value={selectedId} placeholder="공명자 선택" searchPlaceholder="공명자 이름 검색 (한국어·영어)" emptyMessage="검색한 공명자가 없습니다." options={catalog.characters.map((entry) => ({ value: entry.id, label: entry.name, keywords: [entry.englishName ?? "", getWuwaEchoGuide(entry.id)?.englishName ?? ""], icon: <WuwaIcon entity={entry} size={24} className="size-6" />, description: getWuwaEchoGuide(entry.id)?.role ?? "추천 미검증" }))} onValueChange={(id) => { if (characterId === undefined) setInternalId(id); onChooseCharacter?.(id); }} /></div>
      {!character ? <WuwaEmpty>선택한 공명자의 도감 정보가 없습니다.</WuwaEmpty> : guide ? <CharacterGuide key={character.id} character={character} guide={guide} catalog={catalog} /> : <div className="space-y-3"><WuwaEmpty>{character.name}의 공명자별 추천은 아직 검증하지 않았습니다. 검증 전에는 속성만으로 세트나 부옵션을 추천하지 않습니다.</WuwaEmpty><Button asChild variant="link" size="content"><a href={WUWA_GUIDES_SOURCE} target="_blank" rel="noopener noreferrer">공명자 가이드 목록<ExternalLink className="size-3.5" /></a></Button></div>}
    </div>
  </WuwaPanel>;
}
