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
import { compareStageSkills, egoStage, identityStage } from "@/modules/limbus/stages";
import type { LimbusWorkspace } from "@/modules/limbus/workspace";

export type LimbusEditorProps = { catalog: LimbusCatalog; state: LimbusWorkspace; onChange: (next: LimbusWorkspace) => void; disabled: boolean };
const PAGE_SIZE = 24;

function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: { value: string; label: string }[] }) {
  return <div className="min-w-0 space-y-2"><Label>{label}</Label><Select value={value} onValueChange={onChange}><SelectTrigger aria-label={label} className="w-full"><SelectValue /></SelectTrigger><SelectContent>{options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent></Select></div>;
}

function SkillDetails({ skill }: { skill: LimbusSkill }) {
  return <section className="min-w-0 space-y-1 rounded-lg border p-3"><h4 className="break-words font-medium">{skill.name}</h4>{skill.effectsLocalization === "en" && <Badge variant="outline">효과 영문 원문</Badge>}<p className="text-xs text-muted-foreground">{skill.sin && SIN_LABELS[skill.sin]} · {skill.attackType ?? "공격 유형 미제공"} · 기본 {skill.basePower} / 코인 {skill.coinPower >= 0 ? "+" : ""}{skill.coinPower} × {skill.coins}{skill.uptie ? ` · ${skill.uptie}단계 기준` : ""}</p>{skill.attackWeight !== undefined && <p className="text-xs text-muted-foreground">공격 가중치 {skill.attackWeight} · 레벨 보정 {skill.levelCorrection ?? 0}{skill.count ? ` · 편성 ${skill.count}장` : ""}{skill.coinTypes?.includes("unbreakable") ? " · 파괴 불가 코인 포함" : ""}{skill.sanityCost !== undefined ? ` · 정신력 비용 ${skill.sanityCost}` : ""}{skill.noClash ? " · 합 불가" : ""}</p>}<p className="whitespace-pre-wrap break-words text-sm">{skill.description || "상세 효과 미제공"}</p></section>;
}

function ComparisonText({ label, before, after }: { label: string; before: string; after: string }) {
  return <section className="min-w-0 space-y-2"><div className="flex flex-wrap items-center gap-2"><h4 className="font-medium">{label}</h4><Badge variant={before === after ? "outline" : "secondary"}>{before === after ? "변경 없음" : "변경"}</Badge></div><div className="grid min-w-0 gap-3 md:grid-cols-2">{[before, after].map((text, index) => <p key={index} className="min-w-0 whitespace-pre-wrap break-words rounded-lg border p-3 text-sm"><span className="mb-1 block text-xs text-muted-foreground">{index === 0 ? "비교 전" : "비교 후"}</span>{text || "이 단계에서는 해금되지 않음"}</p>)}</div></section>;
}

function SkillComparison({ label, before, after }: { label: string; before: LimbusSkill[]; after: LimbusSkill[] }) {
  const statusLabels = { unlocked: "해금", removed: "이 단계에서 미제공", unchanged: "변경 없음", changed: "변경" };
  return <section className="min-w-0 space-y-3"><h3 className="font-semibold">{label}</h3>{compareStageSkills(before, after).map(pair => <div key={pair.id} className="min-w-0 space-y-2"><Badge variant={pair.status === "unchanged" ? "outline" : "secondary"}>{statusLabels[pair.status]}</Badge><div className="grid min-w-0 gap-3 md:grid-cols-2">{[pair.from, pair.to].map((skill, index) => <div key={index} className="min-w-0 space-y-1"><p className="text-xs text-muted-foreground">{index === 0 ? "비교 전" : "비교 후"}</p>{skill ? <SkillDetails skill={skill} /> : <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">이 단계에서는 해금되지 않음</p>}</div>)}</div></div>)}{!before.length && !after.length && <p className="text-sm text-muted-foreground">해당 스킬 없음</p>}</section>;
}

/** No fallback to the four-stage snapshot: an unavailable stage is explicitly reported. */
export function LimbusStageComparison({ entry }: { entry: LimbusIdentity | LimbusEgo }) {
  const stages = entry.stages ?? [];
  const [from, setFrom] = useState(stages.at(-2)?.stage ?? 3);
  const [to, setTo] = useState(stages.at(-1)?.stage ?? 4);
  const options = stages.map(value => ({ value: String(value.stage), label: `${value.stage}단계` }));
  const before = "skills" in entry ? identityStage(entry, from) : egoStage(entry, from);
  const after = "skills" in entry ? identityStage(entry, to) : egoStage(entry, to);
  const costText = (cost: LimbusEgo["resourceCost"], sanityCost: number) => `죄악 기본 비용: ${Object.entries(cost).map(([sin, amount]) => `${SIN_LABELS[sin as keyof typeof SIN_LABELS]} ${amount}`).join(" · ") || "없음"}\n정신력 비용: ${sanityCost}`;
  const statsText = (stage: NonNullable<LimbusIdentity["stages"]>[number]) => `HP 기본 ${stage.hp.base} / 레벨 계수 ${stage.hp.level}\n속도 ${stage.speed.join("–")} · 방어 레벨 보정 ${stage.defenseCorrection}\n흐트러짐 구간 ${stage.staggerThresholds.map(value => `${value}%`).join(" / ")}\n물리 내성 ${Object.entries(stage.resistances).map(([type, value]) => `${({ slash: "참격", pierce: "관통", blunt: "타격" } as Record<string, string>)[type] ?? type} ${value}배`).join(" · ")}`;
  return <div className="min-w-0 space-y-5" data-testid="limbus-stage-comparison"><div className="grid min-w-0 gap-3 rounded-lg border bg-muted/30 p-3 sm:grid-cols-2"><FilterSelect label="비교 전 단계" value={String(from)} onChange={value => setFrom(Number(value))} options={options} /><FilterSelect label="비교 후 단계" value={String(to)} onChange={value => setTo(Number(value))} options={options} /></div><p className="text-sm" aria-live="polite">{"skills" in entry ? "동기화" : "해석"} {from}단계 → {to}단계{from === to ? " · 같은 단계 비교" : ""}</p><p className="text-xs text-muted-foreground">스킬 위력은 조건부 보너스 적용 전 기본값입니다. 효과의 조건·추가 위력과 자원 절감은 원문을 함께 확인하세요.</p>{!before || !after ? <p role="alert">선택한 단계의 원본 데이터가 없습니다.</p> : "skills" in before && "skills" in after ? <><ComparisonText label="기본 능력치" before={statsText(before)} after={statsText(after)} /><SkillComparison label="동기화 스킬" before={before.skills} after={after.skills} /><ComparisonText label="전투 패시브" before={before.passive} after={after.passive} /><ComparisonText label="서포트 패시브" before={before.supportPassive} after={after.supportPassive} /></> : "awakeningSkills" in before && "awakeningSkills" in after ? <><ComparisonText label="사용 자원" before={costText(before.resourceCost, before.sanityCost)} after={costText(after.resourceCost, after.sanityCost)} /><ComparisonText label="죄악 내성" before={Object.entries(before.resistances ?? {}).map(([sin, value]) => `${SIN_LABELS[sin as keyof typeof SIN_LABELS]} ${value}배`).join(" · ") || "원본 미제공"} after={Object.entries(after.resistances ?? {}).map(([sin, value]) => `${SIN_LABELS[sin as keyof typeof SIN_LABELS]} ${value}배`).join(" · ") || "원본 미제공"} /><SkillComparison label="각성 스킬" before={before.awakeningSkills} after={after.awakeningSkills} /><SkillComparison label="침식 스킬" before={before.corrosionSkills} after={after.corrosionSkills} /><ComparisonText label="E.G.O 패시브" before={before.passive} after={after.passive} /></> : null}</div>;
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
    <Dialog open={detail !== null} onOpenChange={(open) => { if (!open) setDetail(null); }}><DialogContent className="auto-rows-max max-h-[85dvh] overflow-y-auto sm:max-w-5xl">{detail && <><DialogHeader><DialogTitle className="pr-8 leading-snug">{detail.name}</DialogTitle><DialogDescription>{sinnerName(detail.sinnerId)} · {detail.localization === "en" ? "영문 원문 · " : ""}원본 데이터의 동기화·해석 기준 단계 효과를 비교합니다. 변경되지 않은 수치도 함께 표시합니다.</DialogDescription></DialogHeader><CatalogImage src={detail.image} alt={`${detail.name} 전체 일러스트`} className="mx-auto w-full max-w-sm" />{detail.stages?.length ? <LimbusStageComparison key={detail.id} entry={detail} /> : "skills" in detail ? <><p className="text-xs text-muted-foreground">스킬별 표시된 동기화 단계 기준 · 1/2/3스킬 편성 비율 3/2/1</p>{detail.skills.map((skill, index) => <SkillDetails key={`${skill.id}-${index}`} skill={skill} />)}<section><h4 className="font-medium">전투 패시브</h4><p className="whitespace-pre-wrap text-sm">{detail.passive || "미제공"}</p></section><section><h4 className="font-medium">서포트 패시브</h4><p className="whitespace-pre-wrap text-sm">{detail.supportPassive || "미제공"}</p></section></> : <><p className="text-sm">죄악 비용: {Object.entries(detail.resourceCost).map(([sin, cost]) => `${SIN_LABELS[sin as keyof typeof SIN_LABELS]} ${cost}`).join(" · ") || "없음"} · 정신력 {detail.sanityCost}</p><SkillDetails skill={detail.awakening} />{detail.corrosion && <SkillDetails skill={detail.corrosion} />}<section><h4 className="font-medium">패시브</h4><p className="whitespace-pre-wrap text-sm">{detail.passive || "미제공"}</p></section></>}</>}</DialogContent></Dialog>
  </div>;
}
