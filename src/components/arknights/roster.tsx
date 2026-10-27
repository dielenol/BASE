"use client";

import { Check, Plus, Search, SlidersHorizontal, Star, Trash2 } from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { createEmptyOperatorProgress, type ArknightsAccountState, type OperatorProgress } from "@/modules/arknights/state";
import type { ArknightsCatalog, ArknightsOperator } from "@/modules/arknights/catalog-types";
import { ARKNIGHTS_REFERENCE, compareOperators, getOperatorRelease, type OperatorSort } from "@/modules/arknights/reference";
import { Choice, Empty, NumberField, OperatorAvatar, Panel, professionNames } from "./primitives";

export function ProgressEditor({ operator, value, onChange, disabled, target = false }: { operator: ArknightsOperator; value: OperatorProgress; onChange: (progress: OperatorProgress) => void; disabled?: boolean; target?: boolean }) {
  const prefix = target ? "목표 " : "현재 ";
  const maxLevel = operator.phases[value.elite]?.maxLevel ?? 1;
  function patch(next: Partial<OperatorProgress>) { onChange({ ...value, ...next }); }
  return <div className="space-y-4">
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <Choice label={`${prefix}정예 단계`} value={String(value.elite)} onChange={(elite) => patch({ elite: Number(elite), level: Math.min(value.level, operator.phases[Number(elite)]?.maxLevel ?? 1), skillLevel: Math.min(value.skillLevel, Math.min(Number(elite) > 0 ? 7 : 4, operator.skillCosts.length + 1)), ...(Number(elite) < 2 ? { masteries: {}, modules: {} } : {}) })} options={operator.phases.map((_, index) => ({ value: String(index), label: `정예 ${index}` }))} disabled={disabled} />
      <NumberField label={`${prefix}레벨`} min={1} max={maxLevel} value={value.level} onChange={(level) => patch({ level, modules: Object.fromEntries(Object.entries(value.modules).filter(([id]) => (operator.modules.find((module) => module.id === id)?.unlockLevel ?? Infinity) <= level)) })} disabled={disabled} />
      <NumberField label={`${prefix}스킬 레벨`} min={1} max={Math.min(value.elite > 0 ? 7 : 4, operator.skillCosts.length + 1)} value={value.skillLevel} onChange={(skillLevel) => patch({ skillLevel, ...(skillLevel < 7 ? { masteries: {} } : {}) })} disabled={disabled} />
      {!target && <NumberField label="잠재 단계" min={1} max={6} value={value.potential} onChange={(potential) => patch({ potential })} disabled={disabled} />}
    </div>
    {operator.skills.some((skill) => skill.masteryCosts.length > 0) && <div><p className="mb-2 text-xs font-medium">스킬 특화 <span className="font-normal text-muted-foreground">정예 2 · 스킬 레벨 7 필요</span></p><div className="grid gap-3 sm:grid-cols-3">{operator.skills.filter((skill) => skill.masteryCosts.length > 0).map((skill, index) => <Choice key={skill.id} label={`S${index + 1} ${skill.name}`} value={String(value.masteries[skill.id] ?? 0)} onChange={(rank) => patch({ masteries: { ...value.masteries, [skill.id]: Number(rank) } })} options={[0, 1, 2, 3].map((rank) => ({ value: String(rank), label: rank ? `특화 ${rank}` : "특화 없음" }))} disabled={disabled || value.elite < 2 || value.skillLevel < 7} />)}</div></div>}
    {operator.modules.length > 0 && <div><p className="mb-2 text-xs font-medium">모듈 <span className="font-normal text-muted-foreground">개방 레벨·신뢰도·임무는 별도 확인</span></p><div className="grid gap-3 sm:grid-cols-2">{operator.modules.map((module) => <Choice key={module.id} label={`${module.type} · ${module.name}`} value={String(value.modules[module.id] ?? 0)} onChange={(rank) => patch({ modules: { ...value.modules, [module.id]: Number(rank) } })} options={[0, 1, 2, 3].map((rank) => ({ value: String(rank), label: rank ? `${rank}단계` : "미개방" }))} disabled={disabled || value.elite < 2 || value.level < module.unlockLevel} />)}</div></div>}
  </div>;
}

export function GoalDialog({ operator, current, initialTarget, initialPriority = 1, operators, onOperatorChange, onAdd, onClose, disabled }: { operator: ArknightsOperator; current?: OperatorProgress; initialTarget?: OperatorProgress; initialPriority?: number; operators?: ArknightsOperator[]; onOperatorChange?: (operator: ArknightsOperator) => void; onAdd: (target: OperatorProgress, priority: number) => void; onClose: () => void; disabled?: boolean }) {
  const [target, setTarget] = useState(initialTarget ?? { ...(current ?? createEmptyOperatorProgress()), elite: Math.min(2, operator.phases.length - 1), level: Math.min(Math.max(60, current?.level ?? 1), operator.phases[Math.min(2, operator.phases.length - 1)]?.maxLevel ?? 1), skillLevel: Math.min(operator.phases.length > 1 ? 7 : 4, operator.skillCosts.length + 1) });
  const [priority, setPriority] = useState(initialPriority);
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>{operator.name} 육성 목표</DialogTitle><DialogDescription>목표를 추가한 뒤 상단의 변경사항 저장으로 사이트에 보관하세요.</DialogDescription></DialogHeader>{operators && onOperatorChange && <Choice label="목표 오퍼레이터" value={operator.id} onChange={(id) => { const selected = operators.find((item) => item.id === id); if (selected) onOperatorChange(selected); }} options={operators.map((item) => ({ value: item.id, label: item.name }))} disabled={disabled} />}<ProgressEditor operator={operator} value={target} onChange={setTarget} target disabled={disabled} /><NumberField label="우선순위 (작을수록 먼저)" min={1} max={999} value={priority} onChange={setPriority} disabled={disabled} /><Button disabled={disabled} onClick={() => { onAdd(target, priority); onClose(); }}><Plus />육성 목표 추가</Button></DialogContent></Dialog>;
}

export function RosterPanel({ catalog, state, onChange, onGoal, disabled }: { catalog: ArknightsCatalog; state: ArknightsAccountState; onChange: (state: ArknightsAccountState) => void; onGoal: (operator: ArknightsOperator) => void; disabled: boolean }) {
  const [query, setQuery] = useState("");
  const [ownership, setOwnership] = useState("all");
  const [profession, setProfession] = useState("all");
  const [rarity, setRarity] = useState("all");
  const [sort, setSort] = useState<OperatorSort>("release-desc");
  const [selected, setSelected] = useState<ArknightsOperator>();
  const [draft, setDraft] = useState<OperatorProgress>(createEmptyOperatorProgress());
  const [page, setPage] = useState(1);
  const filtered = catalog.operators.filter((operator) => `${operator.name} ${operator.englishName}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()) && (ownership === "all" || (ownership === "owned" ? Boolean(state.roster[operator.id]) : !state.roster[operator.id])) && (profession === "all" || operator.profession === profession) && (rarity === "all" || operator.rarity === Number(rarity))).sort((a, b) => compareOperators(a, b, sort));
  function filter(action: () => void) { action(); setPage(1); }
  function select(operator: ArknightsOperator) { setSelected(operator); setDraft(state.roster[operator.id] ?? createEmptyOperatorProgress()); }
  return <Panel title="오퍼레이터" description={`보유 ${Object.keys(state.roster).length}명 · 한국 서버 데이터 ${catalog.operators.length}명. 이름과 직군으로 찾아 필요한 오퍼레이터의 육성 상태만 기록하세요.`}>
    <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.6fr)_repeat(4,minmax(0,1fr))]">
      <div className="relative self-end"><Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" /><Input aria-label="오퍼레이터 검색" placeholder="이름 · 영문명 검색" value={query} className="pl-9" onChange={(event) => filter(() => setQuery(event.target.value))} /></div>
      <Choice label="보유 상태" value={ownership} onChange={(value) => filter(() => setOwnership(value))} options={[{ value: "all", label: "전체 오퍼레이터" }, { value: "owned", label: "보유 오퍼레이터" }, { value: "missing", label: "미보유 오퍼레이터" }]} />
      <Choice label="직군" value={profession} onChange={(value) => filter(() => setProfession(value))} options={[{ value: "all", label: "전체 직군" }, ...Object.entries(professionNames).map(([value, label]) => ({ value, label }))]} />
      <Choice label="희귀도" value={rarity} onChange={(value) => filter(() => setRarity(value))} options={[{ value: "all", label: "전체 희귀도" }, ...[6, 5, 4, 3, 2, 1].map((rank) => ({ value: String(rank), label: `${rank}★` }))]} />
      <Choice label="정렬" value={sort} onChange={(value) => filter(() => setSort(value as OperatorSort))} options={[{ value: "release-desc", label: "출시 최신순" }, { value: "release-asc", label: "출시 오래된순" }, { value: "rarity", label: "희귀도순" }, { value: "name", label: "이름순" }]} />
    </div>
    <p className="mb-3 text-xs leading-relaxed text-muted-foreground">출시순은 원작 중국 서버(CN) 기준입니다. 한국 서버 출시일과 다를 수 있으며, 날짜 미확인 오퍼레이터는 마지막에 표시합니다. <a href={ARKNIGHTS_REFERENCE.release.sources[0].url} target="_blank" rel="noreferrer" className="text-cyan-600 hover:underline dark:text-cyan-400">출시일 출처</a> · {ARKNIGHTS_REFERENCE.fetchedAt.slice(0, 10)} 수집</p>
    <div className="mb-3 flex items-center gap-2 text-xs text-muted-foreground"><SlidersHorizontal className="size-3.5" />검색 결과 {filtered.length}명</div>
    {filtered.length === 0 ? <Empty>조건에 맞는 오퍼레이터가 없습니다. 검색어나 필터를 조정하세요.</Empty> : <div className="grid grid-cols-2 gap-2 min-[480px]:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">{filtered.slice(0, page * 36).map((operator) => {
      const progress = state.roster[operator.id];
      return <Button key={operator.id} variant="outline" size="content" aria-label={`${operator.name} 상세${progress ? " · 보유" : ""}`} onClick={() => select(operator)} className="relative flex-col gap-0 overflow-hidden rounded-xl p-0 text-left hover:border-cyan-500/60 hover:bg-cyan-500/5">
        <div className="relative flex w-full justify-center bg-gradient-to-br from-muted via-muted/40 to-cyan-500/10 p-2"><OperatorAvatar operator={operator} className="size-24 transition-transform group-hover/button:scale-105" />{progress && <span className="absolute top-2 right-2 rounded-full bg-cyan-600 p-1 text-white"><Check className="size-3" /></span>}</div>
        <div className="w-full min-w-0 p-2.5"><span className="mb-1 block text-[10px] tracking-widest text-amber-500">{"★".repeat(operator.rarity)}</span><span className="block truncate text-sm font-semibold">{operator.name}</span><span className="mt-1 block text-[10px] text-muted-foreground">CN {getOperatorRelease(operator.id).date ?? "출시일 미확인"}</span><span className="mt-1 flex flex-wrap gap-x-1 text-[10px] text-muted-foreground"><span>{professionNames[operator.profession]}</span><span>{progress ? `E${progress.elite} · Lv.${progress.level}` : "미보유"}</span></span></div>
      </Button>;
    })}</div>}
    {filtered.length > page * 36 && <Button variant="outline" size="content" className="mt-4 w-full" onClick={() => setPage((value) => value + 1)}>오퍼레이터 더 보기 ({Math.min(page * 36, filtered.length)} / {filtered.length})</Button>}
    {selected && <Dialog open onOpenChange={(open) => { if (!open) setSelected(undefined); }}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl"><DialogHeader><div className="flex items-center gap-3"><OperatorAvatar operator={selected} className="size-20 rounded-xl bg-muted" /><div><p className="mb-1 text-xs text-amber-500">{"★".repeat(selected.rarity)}</p><DialogTitle>{selected.name}</DialogTitle><DialogDescription className="mt-1">{professionNames[selected.profession]} · {selected.englishName}</DialogDescription></div></div></DialogHeader><div className="flex flex-wrap gap-1">{selected.tags.map((tag) => <Badge variant="secondary" key={tag}>{catalog.recruitmentTags.find((item) => item.id === tag)?.name ?? tag}</Badge>)}</div><ProgressEditor operator={selected} value={draft} onChange={setDraft} disabled={disabled} /><div className="flex flex-wrap gap-2"><Button size="content" disabled={disabled} onClick={() => { onChange({ ...state, roster: { ...state.roster, [selected.id]: draft } }); setSelected(undefined); }}><Check />{state.roster[selected.id] ? "육성 상태 적용" : "보유 등록"}</Button><Button variant="outline" size="content" disabled={disabled} onClick={() => { onGoal(selected); setSelected(undefined); }}><Star />목표 추가</Button>{state.roster[selected.id] && <Button variant="ghost" size="content" className="text-destructive" disabled={disabled} onClick={() => { const roster = { ...state.roster }; delete roster[selected.id]; onChange({ ...state, roster }); setSelected(undefined); }}><Trash2 />보유 해제</Button>}</div></DialogContent></Dialog>}
  </Panel>;
}
