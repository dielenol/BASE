"use client";

import { useMemo, useState } from "react";

import { CatalogImage } from "@/components/limbus/catalog-image";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LIMBUS_SINNERS, SIN_LABELS, keywordName, sinnerName, type LimbusCatalog, type LimbusEgo, type LimbusIdentity, type LimbusSkill } from "@/modules/limbus/types";
import type { LimbusWorkspace } from "@/modules/limbus/workspace";

export type LimbusEditorProps = { catalog: LimbusCatalog; state: LimbusWorkspace; onChange: (next: LimbusWorkspace) => void; disabled: boolean };
const PAGE_SIZE = 24;

function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: { value: string; label: string }[] }) {
  return <div className="min-w-0 space-y-2"><Label>{label}</Label><Select value={value} onValueChange={onChange}><SelectTrigger aria-label={label} className="w-full"><SelectValue /></SelectTrigger><SelectContent>{options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent></Select></div>;
}

function SkillDetails({ skill }: { skill: LimbusSkill }) {
  return <section className="space-y-1 rounded-lg border p-3"><h4 className="font-medium">{skill.name}</h4><p className="text-xs text-muted-foreground">{skill.sin && SIN_LABELS[skill.sin]} · {skill.attackType ?? "공격 유형 미제공"} · 기본 {skill.basePower} / 코인 {skill.coinPower >= 0 ? "+" : ""}{skill.coinPower} × {skill.coins}{skill.uptie ? ` · ${skill.uptie}단계 기준` : ""}</p><p className="whitespace-pre-wrap text-sm">{skill.description || "상세 효과 미제공"}</p></section>;
}

export function LimbusCollection({ catalog, state, onChange, disabled }: LimbusEditorProps) {
  const [kind, setKind] = useState("identity");
  const [search, setSearch] = useState("");
  const [sinner, setSinner] = useState("all");
  const [keyword, setKeyword] = useState("all");
  const [ownership, setOwnership] = useState("all");
  const [page, setPage] = useState(0);
  const [detail, setDetail] = useState<LimbusIdentity | LimbusEgo | null>(null);
  const identities = kind === "identity";
  const entries = identities ? catalog.identities : catalog.egos;
  const filtered = useMemo(() => entries.filter((entry) => {
    const owned = identities ? Boolean(state.ownedIdentities[entry.id]) : Boolean(state.ownedEgos[entry.id]);
    const matchesSearch = `${entry.name} ${entry.nameEn} ${sinnerName(entry.sinnerId)}`.toLocaleLowerCase().includes(search.toLocaleLowerCase().trim());
    return matchesSearch && (sinner === "all" || entry.sinnerId === Number(sinner)) && (keyword === "all" || entry.keywords.includes(keyword)) && (ownership === "all" || (ownership === "owned" ? owned : !owned));
  }), [entries, identities, keyword, ownership, search, sinner, state.ownedEgos, state.ownedIdentities]);
  const maxPage = Math.max(0, Math.ceil(filtered.length / PAGE_SIZE) - 1);
  const currentPage = Math.min(page, maxPage);
  const keywords = [...new Set(entries.flatMap((entry) => entry.keywords))].sort();
  function resetFilter(action: () => void) { action(); setPage(0); }
  function toggleOwned(id: string, checked: boolean) {
    if (disabled) return;
    if (identities) {
      const ownedIdentities = { ...state.ownedIdentities };
      if (checked) ownedIdentities[id] = { level: 1, uptie: 1 }; else delete ownedIdentities[id];
      onChange({ ...state, ownedIdentities });
    } else {
      const ownedEgos = { ...state.ownedEgos };
      if (checked) ownedEgos[id] = { threadspin: 1 }; else delete ownedEgos[id];
      onChange({ ...state, ownedEgos });
    }
  }
  return <div className="space-y-4">
    <Tabs value={kind} onValueChange={(value) => resetFilter(() => { setKind(value); setKeyword("all"); })}><TabsList aria-label="컬렉션 종류"><TabsTrigger value="identity">인격 {catalog.identities.length}</TabsTrigger><TabsTrigger value="ego">E.G.O {catalog.egos.length}</TabsTrigger></TabsList></Tabs>
    <div className="grid min-w-0 gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 xl:grid-cols-4">
      <div className="min-w-0 space-y-2"><Label htmlFor="limbus-catalog-search">이름 검색</Label><Input id="limbus-catalog-search" value={search} onChange={(event) => resetFilter(() => setSearch(event.target.value))} placeholder="인격, E.G.O, 수감자" /></div>
      <FilterSelect label="수감자" value={sinner} onChange={(value) => resetFilter(() => setSinner(value))} options={[{ value: "all", label: "모든 수감자" }, ...LIMBUS_SINNERS.map((name, index) => ({ value: String(index + 1), label: name }))]} />
      <FilterSelect label="키워드" value={keyword} onChange={(value) => resetFilter(() => setKeyword(value))} options={[{ value: "all", label: "모든 키워드" }, ...keywords.map((value) => ({ value, label: keywordName(value) }))]} />
      <FilterSelect label="보유 상태" value={ownership} onChange={(value) => resetFilter(() => setOwnership(value))} options={[{ value: "all", label: "전체" }, { value: "owned", label: "보유" }, { value: "missing", label: "미보유" }]} />
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm text-muted-foreground">{filtered.length}개 · 보유와 육성 단계는 직접 기록합니다.</p><div className="flex items-center gap-2"><Button variant="outline" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>이전</Button><span className="text-sm" aria-live="polite">{currentPage + 1} / {maxPage + 1}</span><Button variant="outline" disabled={currentPage >= maxPage} onClick={() => setPage(currentPage + 1)}>다음</Button></div></div>
    {filtered.length === 0 && <p className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">조건에 맞는 항목이 없습니다.</p>}
    <div className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">{filtered.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE).map((entry) => {
      const ownedIdentity = state.ownedIdentities[entry.id];
      const ownedEgo = state.ownedEgos[entry.id];
      const owned = identities ? Boolean(ownedIdentity) : Boolean(ownedEgo);
      const maxTier = "rarity" in entry ? entry.maxUptie ?? 4 : entry.maxThreadspin ?? 4;
      return <article key={entry.id} className="min-w-0 space-y-3 rounded-xl border bg-card p-3">
        <CatalogImage src={entry.image} alt={`${sinnerName(entry.sinnerId)} ${entry.name} ${identities ? "인격" : "E.G.O"} 일러스트`} />
        <div className="space-y-1"><div className="flex flex-wrap items-center gap-1.5"><Badge variant="outline">{sinnerName(entry.sinnerId)}</Badge><Badge variant="secondary">{"rarity" in entry ? `${"0".repeat(entry.rarity)}` : entry.rank}</Badge>{entry.localization === "en" && <Badge variant="outline">영문 원문</Badge>}</div><h3 className="break-words text-sm font-semibold leading-snug">{entry.name}</h3><p className="text-xs text-muted-foreground">{entry.keywords.map(keywordName).join(" · ") || "특성 키워드 없음"}</p></div>
        <div className="flex flex-wrap items-center justify-between gap-3"><Label htmlFor={`owned-${entry.id}`}><Checkbox id={`owned-${entry.id}`} checked={owned} disabled={disabled} onCheckedChange={(checked) => toggleOwned(entry.id, checked === true)} />보유</Label><Button size="sm" variant="outline" onClick={() => setDetail(entry)}>상세 보기</Button></div>
        {owned && <div className="grid grid-cols-2 gap-2">{identities && ownedIdentity && <div className="space-y-2"><Label htmlFor={`level-${entry.id}`}>레벨</Label><Input id={`level-${entry.id}`} type="number" min={1} max={catalog.growth.levelCap} value={ownedIdentity.level} disabled={disabled} onChange={(event) => { const level = Number(event.target.value); if (Number.isInteger(level) && level >= 1 && level <= catalog.growth.levelCap) onChange({ ...state, ownedIdentities: { ...state.ownedIdentities, [entry.id]: { ...ownedIdentity, level } } }); }} /></div>}<div className="space-y-2"><Label>{identities ? "동기화" : "해석"}</Label><Select value={String(identities ? ownedIdentity?.uptie : ownedEgo?.threadspin)} disabled={disabled} onValueChange={(value) => { if (identities && ownedIdentity) onChange({ ...state, ownedIdentities: { ...state.ownedIdentities, [entry.id]: { ...ownedIdentity, uptie: Number(value) } } }); if (!identities && ownedEgo) onChange({ ...state, ownedEgos: { ...state.ownedEgos, [entry.id]: { threadspin: Number(value) } } }); }}><SelectTrigger aria-label={`${entry.name} ${identities ? "동기화" : "해석"}`} className="w-full"><SelectValue /></SelectTrigger><SelectContent>{Array.from({ length: maxTier }, (_, index) => <SelectItem key={index + 1} value={String(index + 1)}>{index + 1}단계</SelectItem>)}</SelectContent></Select></div></div>}
      </article>;
    })}</div>
    <Dialog open={detail !== null} onOpenChange={(open) => { if (!open) setDetail(null); }}><DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">{detail && <><DialogHeader><DialogTitle className="pr-8 leading-snug">{detail.name}</DialogTitle><DialogDescription>{sinnerName(detail.sinnerId)} · {detail.localization === "en" ? "영문 원문 · " : ""}카탈로그의 기준 단계 효과입니다. 보유 육성 단계에 따라 게임 내 효과가 달라집니다.</DialogDescription></DialogHeader><CatalogImage src={detail.image} alt={`${detail.name} 전체 일러스트`} className="mx-auto w-full max-w-sm" />{"skills" in detail ? <><p className="text-xs text-muted-foreground">스킬별 표시된 동기화 단계 기준 · 1/2/3스킬 편성 비율 3/2/1</p>{detail.skills.map((skill, index) => <SkillDetails key={`${skill.id}-${index}`} skill={skill} />)}<section><h4 className="font-medium">전투 패시브</h4><p className="whitespace-pre-wrap text-sm">{detail.passive || "미제공"}</p></section><section><h4 className="font-medium">서포트 패시브</h4><p className="whitespace-pre-wrap text-sm">{detail.supportPassive || "미제공"}</p></section></> : <><p className="text-sm">죄악 비용: {Object.entries(detail.resourceCost).map(([sin, cost]) => `${SIN_LABELS[sin as keyof typeof SIN_LABELS]} ${cost}`).join(" · ") || "없음"} · 정신력 {detail.sanityCost}</p><SkillDetails skill={detail.awakening} />{detail.corrosion && <SkillDetails skill={detail.corrosion} />}<section><h4 className="font-medium">패시브</h4><p className="whitespace-pre-wrap text-sm">{detail.passive || "미제공"}</p></section></>}</>}</DialogContent></Dialog>
  </div>;
}
