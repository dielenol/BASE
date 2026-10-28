"use client";

import { ChevronDown, Plus, Search } from "lucide-react";
import { useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PaginationControls } from "@/components/ui/pagination-controls";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { WUWA_ELEMENTS, WUWA_WEAPON_TYPES } from "@/modules/wuthering-waves/catalog-labels";
import type { WuwaAscension, WuwaCatalog, WuwaCharacter, WuwaCost, WuwaEcho, WuwaEntity, WuwaSonata, WuwaWeapon } from "@/modules/wuthering-waves/catalog-types";
import { WuwaChoice, WuwaEmpty, WuwaIcon, WuwaPanel } from "./primitives";

type CatalogTab = "characters" | "weapons" | "echoes" | "sonatas";
type Selection = { tab: "characters"; entity: WuwaCharacter } | { tab: "weapons"; entity: WuwaWeapon } | { tab: "echoes"; entity: WuwaEcho } | { tab: "sonatas"; entity: WuwaSonata };
const tabs: { value: CatalogTab; label: string }[] = [{ value: "characters", label: "공명자" }, { value: "weapons", label: "무기" }, { value: "echoes", label: "에코" }, { value: "sonatas", label: "소나타" }];
const PAGE_SIZE = 24;

function MaterialCost({ cost, catalog }: { cost: WuwaCost; catalog: WuwaCatalog }) {
  const entries = Object.entries(cost).filter(([, quantity]) => quantity > 0);
  if (!entries.length) return <p className="text-xs text-muted-foreground">필요 재료 없음</p>;
  return <div className="grid gap-2 sm:grid-cols-2">{entries.map(([id, quantity]) => {
    const item = catalog.items.find((candidate) => candidate.id === id);
    return <div key={id} className="flex min-w-0 items-center gap-2 rounded-lg bg-muted/60 p-2">
      {item && <WuwaIcon entity={item} size={32} className="size-8" />}
      <span className="min-w-0 flex-1 break-words text-xs">{item?.name ?? "재료 정보 미확인"}</span><span className="shrink-0 text-xs tabular-nums">×{quantity.toLocaleString("ko-KR")}</span>
    </div>;
  })}</div>;
}

function Ascensions({ ascensions, catalog }: { ascensions: WuwaAscension[]; catalog: WuwaCatalog }) {
  return <section className="min-w-0 space-y-3"><h3 className="font-semibold">돌파 재료</h3>{ascensions.length ? ascensions.map((phase) => <div key={phase.phase} className="min-w-0 space-y-2 rounded-xl border p-3"><p className="text-xs font-medium">돌파 {phase.phase} · 최대 Lv.{phase.maxLevel}</p><MaterialCost cost={phase.cost} catalog={catalog} /></div>) : <WuwaEmpty>등록된 돌파 재료가 없습니다.</WuwaEmpty>}</section>;
}

function SonataEffects({ sonata }: { sonata: WuwaSonata }) {
  return <div className="space-y-2">{sonata.effects.map((effect) => <div key={effect.pieces} className="rounded-lg bg-muted/50 p-3"><Badge variant="secondary">{effect.pieces}세트</Badge><p className="mt-2 whitespace-pre-line break-words text-sm leading-relaxed [overflow-wrap:anywhere]">{effect.description}</p></div>)}</div>;
}

function CatalogDetail({ selection, catalog, onClose, onCreateBuild, disabled }: { selection: Selection; catalog: WuwaCatalog; onClose: () => void; onCreateBuild: (character: WuwaCharacter) => void; disabled?: boolean }) {
  const { entity } = selection;
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}><DialogContent className="max-h-[88dvh] overflow-y-auto sm:max-w-2xl">
    <DialogHeader className="min-w-0 pr-6"><div className="flex min-w-0 items-center gap-3"><WuwaIcon entity={entity} size={80} className="size-16 rounded-xl bg-muted sm:size-20" /><div className="min-w-0 space-y-2"><DialogTitle className="break-words leading-snug">{entity.name}</DialogTitle><DialogDescription className="break-words">{entity.englishName || tabs.find((tab) => tab.value === selection.tab)?.label}</DialogDescription></div></div></DialogHeader>
    {selection.tab === "characters" && <div className="flex flex-wrap items-center gap-2"><Badge>{selection.entity.rarity}★</Badge><Badge variant="secondary">{WUWA_ELEMENTS[selection.entity.elementId] ?? "속성 미확인"}</Badge><Badge variant="outline">{WUWA_WEAPON_TYPES[selection.entity.weaponType] ?? "무기 유형 미확인"}</Badge></div>}
    {selection.tab === "weapons" && <div className="flex flex-wrap gap-2"><Badge>{selection.entity.rarity}★</Badge><Badge variant="secondary">{WUWA_WEAPON_TYPES[selection.entity.weaponType] ?? "무기 유형 미확인"}</Badge><Badge variant="outline">기초 공격력 {selection.entity.baseAttack}</Badge></div>}
    {entity.description && <p className="whitespace-pre-line break-words text-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">{entity.description}</p>}
    {selection.tab === "characters" && <>
      <Button size="content" disabled={disabled} onClick={() => { onCreateBuild(selection.entity); onClose(); }}><Plus />이 공명자로 빌드 만들기</Button>
      <section className="min-w-0 space-y-3"><h3 className="font-semibold">공명 스킬</h3>{selection.entity.skills.length ? selection.entity.skills.map((skill) => <div key={skill.id} className="min-w-0 space-y-2 rounded-xl border p-3"><h4 className="break-words text-sm font-medium">{skill.name}</h4><p className="whitespace-pre-line break-words text-xs leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">{skill.description}</p>{skill.levelCosts.length > 0 && <Collapsible><CollapsibleTrigger asChild><Button variant="ghost" size="content" className="w-full justify-between text-xs">스킬 강화 재료<ChevronDown className="size-3.5" /></Button></CollapsibleTrigger><CollapsibleContent className="space-y-3 pt-2">{skill.levelCosts.map((cost, index) => <div key={index} className="space-y-2"><p className="text-xs font-medium">Lv.{index + 1} → Lv.{index + 2}</p><MaterialCost cost={cost} catalog={catalog} /></div>)}</CollapsibleContent></Collapsible>}</div>) : <WuwaEmpty>등록된 스킬 정보가 없습니다.</WuwaEmpty>}</section>
      <Ascensions ascensions={selection.entity.ascensions} catalog={catalog} />
      {Boolean(selection.entity.nodeCosts?.length) && <section className="space-y-3"><h3 className="font-semibold">추가 능력·속성 보너스 재료</h3>{selection.entity.nodeCosts?.map((node) => <div key={node.id} className="space-y-2 rounded-xl border p-3"><p className="text-xs font-medium">{node.name}</p><MaterialCost cost={node.cost} catalog={catalog} /></div>)}</section>}
    </>}
    {selection.tab === "weapons" && <Ascensions ascensions={selection.entity.ascensions} catalog={catalog} />}
    {selection.tab === "echoes" && <section className="min-w-0 space-y-3"><Badge variant="secondary">COST {selection.entity.cost}</Badge><h3 className="font-semibold">소나타 효과</h3>{selection.entity.sonataIds.map((id) => catalog.sonatas.find((sonata) => sonata.id === id)).filter((sonata): sonata is WuwaSonata => Boolean(sonata)).map((sonata) => <div key={sonata.id} className="min-w-0 space-y-2 rounded-xl border p-3"><div className="flex min-w-0 items-center gap-2"><WuwaIcon entity={sonata} size={32} className="size-8" /><h4 className="min-w-0 break-words text-sm font-medium">{sonata.name}</h4></div><SonataEffects sonata={sonata} /></div>)}</section>}
    {selection.tab === "sonatas" && <section className="min-w-0 space-y-3"><h3 className="font-semibold">세트 효과</h3><SonataEffects sonata={selection.entity} /></section>}
  </DialogContent></Dialog>;
}

export function WuwaCatalogPanel({ catalog, onCreateBuild, disabled }: { catalog: WuwaCatalog; onCreateBuild: (character: WuwaCharacter) => void; disabled?: boolean }) {
  const [tab, setTab] = useState<CatalogTab>("characters");
  const [query, setQuery] = useState("");
  const [rarity, setRarity] = useState("all");
  const [element, setElement] = useState("all");
  const [weaponType, setWeaponType] = useState("all");
  const [cost, setCost] = useState("all");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Selection>();
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const filtered = useMemo(() => (catalog[tab] as WuwaEntity[]).filter((entity) => {
    if (!`${entity.name} ${entity.englishName ?? ""}`.toLocaleLowerCase().includes(normalizedQuery)) return false;
    if (tab === "characters") { const character = entity as WuwaCharacter; return (rarity === "all" || character.rarity === Number(rarity)) && (element === "all" || character.elementId === Number(element)) && (weaponType === "all" || character.weaponType === Number(weaponType)); }
    if (tab === "weapons") { const weapon = entity as WuwaWeapon; return (rarity === "all" || weapon.rarity === Number(rarity)) && (weaponType === "all" || weapon.weaponType === Number(weaponType)); }
    return tab !== "echoes" || cost === "all" || (entity as WuwaEcho).cost === Number(cost);
  }), [catalog, tab, normalizedQuery, rarity, element, weaponType, cost]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const label = tabs.find((entry) => entry.value === tab)!.label;
  function filter(action: () => void) { action(); setPage(1); }
  function changeTab(value: string) { setTab(value as CatalogTab); setQuery(""); setRarity("all"); setElement("all"); setWeaponType("all"); setCost("all"); setPage(1); }
  function select(entity: WuwaEntity) {
    if (tab === "characters") setSelected({ tab, entity: entity as WuwaCharacter });
    if (tab === "weapons") setSelected({ tab, entity: entity as WuwaWeapon });
    if (tab === "echoes") setSelected({ tab, entity: entity as WuwaEcho });
    if (tab === "sonatas") setSelected({ tab, entity: entity as WuwaSonata });
  }
  return <WuwaPanel title="명조 도감" description="한국어 공명자·무기·에코·소나타를 찾아보고, 공명자를 골라 나만의 빌드를 시작하세요.">
    <Tabs value={tab} onValueChange={changeTab} className="min-w-0 gap-4">
      <TabsList aria-label="명조 도감 분류" className="grid w-full grid-cols-4"><TabsTrigger value="characters">공명자</TabsTrigger><TabsTrigger value="weapons">무기</TabsTrigger><TabsTrigger value="echoes">에코</TabsTrigger><TabsTrigger value="sonatas">소나타</TabsTrigger></TabsList>
      {tabs.map((entry) => <TabsContent key={entry.value} value={entry.value} className="min-w-0 space-y-4">
        <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative min-w-0 self-end"><Search aria-hidden className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" /><Input aria-label={`${label} 검색`} placeholder="이름 · 영문명 검색" value={query} className="min-w-0 pl-9" onChange={(event) => filter(() => setQuery(event.target.value))} /></div>
          {(tab === "characters" || tab === "weapons") && <WuwaChoice label="희귀도" value={rarity} onChange={(value) => filter(() => setRarity(value))} options={[{ value: "all", label: "전체 희귀도" }, ...[5, 4, 3, 2, 1].map((rank) => ({ value: String(rank), label: `${rank}★` }))]} />}
          {tab === "characters" && <WuwaChoice label="속성" value={element} onChange={(value) => filter(() => setElement(value))} options={[{ value: "all", label: "전체 속성" }, ...Object.entries(WUWA_ELEMENTS).map(([value, label]) => ({ value, label }))]} />}
          {(tab === "characters" || tab === "weapons") && <WuwaChoice label="무기 유형" value={weaponType} onChange={(value) => filter(() => setWeaponType(value))} options={[{ value: "all", label: "전체 무기 유형" }, ...Object.entries(WUWA_WEAPON_TYPES).map(([value, label]) => ({ value, label }))]} />}
          {tab === "echoes" && <WuwaChoice label="에코 COST" value={cost} onChange={(value) => filter(() => setCost(value))} options={[{ value: "all", label: "전체 COST" }, ...[4, 3, 1].map((value) => ({ value: String(value), label: `COST ${value}` }))]} />}
        </div>
        <p role="status" className="text-xs text-muted-foreground">{label} 검색 결과 {filtered.length.toLocaleString("ko-KR")}개</p>
        {filtered.length ? <div className="grid grid-cols-2 gap-2 min-[480px]:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">{filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE).map((entity) => <Button key={entity.id} variant="outline" size="content" aria-label={`${entity.name} 상세 보기`} onClick={() => select(entity)} className="flex min-w-0 flex-col gap-0 overflow-hidden rounded-xl p-0 text-left hover:border-cyan-500/60 hover:bg-cyan-500/5">
          <div className="flex w-full justify-center bg-gradient-to-br from-muted via-muted/40 to-cyan-500/10 p-2"><WuwaIcon entity={entity} size={96} className="size-24 transition-transform group-hover/button:scale-105" /></div>
          <div className="w-full min-w-0 space-y-1 p-2.5"><span className="block break-words text-sm leading-snug font-semibold [overflow-wrap:anywhere]">{entity.name}</span>
            {tab === "characters" && <><span className="block text-xs text-amber-500">{(entity as WuwaCharacter).rarity}★</span><span className="block text-[11px] text-muted-foreground">{WUWA_ELEMENTS[(entity as WuwaCharacter).elementId]} · {WUWA_WEAPON_TYPES[(entity as WuwaCharacter).weaponType]}</span></>}
            {tab === "weapons" && <span className="block text-[11px] text-muted-foreground">{(entity as WuwaWeapon).rarity}★ · {WUWA_WEAPON_TYPES[(entity as WuwaWeapon).weaponType]}</span>}
            {tab === "echoes" && <span className="block text-[11px] text-muted-foreground">COST {(entity as WuwaEcho).cost}</span>}
            {tab === "sonatas" && <span className="block text-[11px] text-muted-foreground">{(entity as WuwaSonata).effects.map((effect) => `${effect.pieces}세트`).join(" · ")}</span>}
          </div>
        </Button>)}</div> : <WuwaEmpty>조건에 맞는 {label}가 없습니다. 검색어나 필터를 조정하세요.</WuwaEmpty>}
        {pageCount > 1 && <PaginationControls page={currentPage} pageCount={pageCount} total={filtered.length} onPageChange={setPage} label={label} />}
      </TabsContent>)}
    </Tabs>
    {selected && <CatalogDetail selection={selected} catalog={catalog} onClose={() => setSelected(undefined)} onCreateBuild={onCreateBuild} disabled={disabled} />}
  </WuwaPanel>;
}
