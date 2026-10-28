"use client";

import { ChevronDown, Pencil, Plus, Sparkles, Trash2 } from "lucide-react";
import { useId, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PaginationControls } from "@/components/ui/pagination-controls";
import { SearchableSelect } from "@/components/ui/searchable-select";
import type { GameRecordInput } from "@/modules/game-hub/types";
import { compareEchoes, ECHO_STATS, ECHO_WEIGHT_FIELDS, scoreEcho } from "@/modules/game-hub/utilities/wuthering-waves";
import type { WuwaCatalog } from "@/modules/wuthering-waves/catalog-types";
import { equippedWuwaEchoes, suggestWuwaEchoes } from "@/modules/wuthering-waves/planning";
import { WuwaChoice, WuwaEmpty, WuwaIcon, WuwaPanel } from "./primitives";

type Candidate = Record<string, string>;
const PAGE_SIZE = 8;
const scoreText = (value: number | undefined) => value === undefined ? "계산 불가" : value.toLocaleString("ko-KR", { maximumFractionDigits: 2 });

function EchoField({ label, value, onChange, numeric = false, disabled }: { label: string; value: string; onChange: (value: string) => void; numeric?: boolean; disabled?: boolean }) {
  const id = useId();
  return <div className="min-w-0 space-y-1.5"><Label htmlFor={id} className="text-xs text-muted-foreground">{label}</Label><Input id={id} aria-label={label} value={value} disabled={disabled} inputMode={numeric ? "decimal" : undefined} maxLength={500} onChange={(event) => onChange(event.target.value)} /></div>;
}

function CandidateEditor({ catalog, initial, fields, disabled, onSave, onClose }: { catalog: WuwaCatalog; initial?: Candidate; fields: Record<string, string>; disabled?: boolean; onSave: (row: Candidate) => void; onClose: () => void }) {
  const firstEcho = catalog.echoes[0];
  const firstSet = catalog.sonatas.find((sonata) => sonata.id === firstEcho?.sonataIds[0]);
  const [row, setRow] = useState<Candidate>(() => initial ? { ...initial } : { echoId: firstEcho?.id ?? "", name: firstEcho?.name ?? "", slot: firstEcho ? String(firstEcho.cost) : "", setId: firstSet?.id ?? "", set: firstSet?.name ?? "", main: "", role: "", ...Object.fromEntries(ECHO_STATS.map((stat) => [stat.key, ""])) });
  const echo = catalog.echoes.find((entry) => entry.id === row.echoId);
  const sonatas = catalog.sonatas.filter((sonata) => echo?.sonataIds.includes(sonata.id));
  const score = scoreEcho(row, fields);
  const valid = Boolean(echo && sonatas.some((sonata) => sonata.id === row.setId) && score.errors.length === 0);
  function patch(key: string, value: string) { setRow((current) => ({ ...current, [key]: value })); }
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}><DialogContent className="max-h-[88dvh] overflow-y-auto sm:max-w-2xl"><DialogHeader className="pr-6"><DialogTitle>{initial ? "에코 후보 편집" : "에코 후보 추가"}</DialogTitle><DialogDescription>주 옵션과 역할을 기록하고, 부 옵션 수치를 입력하세요. 빈 부 옵션은 0으로 계산합니다.</DialogDescription></DialogHeader>
    <div className="grid min-w-0 gap-3 sm:grid-cols-2">
      <div className="min-w-0 space-y-1.5"><Label className="text-xs text-muted-foreground">도감 에코</Label><SearchableSelect ariaLabel="도감 에코" value={row.echoId} disabled={disabled} options={catalog.echoes.map((entry) => ({ value: entry.id, label: entry.name, description: `COST ${entry.cost}`, icon: <WuwaIcon entity={entry} size={24} className="size-6" /> }))} onValueChange={(id) => {
        const next = catalog.echoes.find((entry) => entry.id === id);
        if (!next) return;
        const set = catalog.sonatas.find((entry) => entry.id === (next.sonataIds.includes(row.setId) ? row.setId : next.sonataIds[0]));
        setRow((current) => ({ ...current, echoId: id, name: !current.name || current.name === echo?.name ? next.name : current.name, slot: String(next.cost), setId: set?.id ?? "", set: set?.name ?? "" }));
      }} /></div>
      <WuwaChoice label="소나타" value={row.setId || "none"} disabled={disabled || !sonatas.length} options={sonatas.length ? sonatas.map((sonata) => ({ value: sonata.id, label: sonata.name })) : [{ value: "none", label: "소나타를 확인하세요" }]} onChange={(id) => { const set = sonatas.find((entry) => entry.id === id); setRow((current) => ({ ...current, setId: id, set: set?.name ?? "" })); }} />
      <EchoField label="후보 이름" value={row.name ?? ""} disabled={disabled} onChange={(value) => patch("name", value)} />
      <EchoField label="주 옵션 (수치 포함)" value={row.main ?? ""} disabled={disabled} onChange={(value) => patch("main", value)} />
      <EchoField label="팀 역할" value={row.role ?? ""} disabled={disabled} onChange={(value) => patch("role", value)} />
      <p className="self-end rounded-lg bg-muted p-3 text-xs">{echo ? `COST ${echo.cost}` : "도감 에코를 선택하세요"} · 부옵션 가중합 {scoreText(score.score)}</p>
    </div>
    <div className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3">{ECHO_STATS.map((stat) => <EchoField key={stat.key} label={stat.label} value={row[stat.key] ?? ""} disabled={disabled} numeric onChange={(value) => patch(stat.key, value)} />)}</div>
    {score.errors.length > 0 && <div role="alert" className="space-y-1 text-xs text-destructive">{score.errors.map((error) => <p key={error}>{error}</p>)}</div>}
    {!echo && <p role="alert" className="text-xs text-destructive">기존 후보는 보존됩니다. 변경을 적용하려면 도감 에코를 선택하세요.</p>}
    {echo && !sonatas.some((sonata) => sonata.id === row.setId) && <p role="alert" className="text-xs text-destructive">이 에코에 맞는 소나타를 선택하세요.</p>}
    <Button size="content" disabled={disabled || !valid} onClick={() => { if (echo && valid) onSave({ ...row, name: row.name?.trim() || echo.name, slot: String(echo.cost) }); }}>{initial ? "후보 변경 적용" : "후보 추가"}</Button>
  </DialogContent></Dialog>;
}

export function WuwaEchoPanel({ catalog, draft, onChange, disabled }: { catalog: WuwaCatalog; draft: GameRecordInput; onChange: (next: GameRecordInput) => void; disabled?: boolean }) {
  const candidates = draft.tables.echoCandidates ?? [];
  const equipped = equippedWuwaEchoes(catalog, draft);
  const [editing, setEditing] = useState<{ index?: number }>();
  const [page, setPage] = useState(1);
  const [left, setLeft] = useState("0");
  const [right, setRight] = useState("1");
  const [sonata, setSonata] = useState("all");
  const pageCount = Math.max(1, Math.ceil(candidates.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const leftIndex = Math.min(Number(left), Math.max(0, candidates.length - 1));
  const rightIndex = Math.min(Number(right), Math.max(0, candidates.length - 1));
  const comparison = candidates[leftIndex] && candidates[rightIndex] ? compareEchoes(candidates[leftIndex], candidates[rightIndex], draft.fields) : undefined;
  const suggestion = suggestWuwaEchoes(catalog, draft, sonata === "all" ? undefined : sonata);
  const candidateOptions = candidates.map((row, index) => ({ value: String(index), label: row.name || `이름 없는 후보 ${index + 1}` }));
  function updateTables(tables: GameRecordInput["tables"]) { onChange({ ...draft, tables: { ...draft.tables, ...tables } }); }
  function save(row: Candidate) {
    if (disabled || !editing || (editing.index === undefined && candidates.length >= 100)) return;
    const existingId = editing.index === undefined ? undefined : candidates[editing.index]?.id;
    const ids = new Set(candidates.map((candidate) => candidate.id).filter(Boolean));
    const preserveId = Boolean(existingId && candidates.filter((candidate) => candidate.id === existingId).length === 1);
    let id = preserveId ? existingId! : crypto.randomUUID();
    while (!preserveId && ids.has(id)) id = crypto.randomUUID();
    const next = { ...row, id };
    updateTables({ echoCandidates: editing.index === undefined ? [...candidates, next] : candidates.map((candidate, index) => index === editing.index ? next : candidate) });
    if (editing.index === undefined) setPage(Math.ceil((candidates.length + 1) / PAGE_SIZE));
    setEditing(undefined);
  }
  return <div className="min-w-0 space-y-4">
    <WuwaPanel title="에코 후보" description="부옵션 가중합은 입력한 수치와 가중치의 합입니다. 실제 피해량이나 캐릭터별 티어를 뜻하지 않습니다." action={<Button size="content" disabled={disabled || candidates.length >= 100 || !catalog.echoes.length} onClick={() => setEditing({})}><Plus />후보 추가</Button>}>
      <Collapsible className="mb-4 rounded-xl border p-3"><CollapsibleTrigger asChild><Button variant="ghost" size="content" className="w-full justify-between">부옵션 가중치 편집<ChevronDown className="size-4" /></Button></CollapsibleTrigger><CollapsibleContent className="grid min-w-0 grid-cols-2 gap-3 pt-3 sm:grid-cols-3">{ECHO_WEIGHT_FIELDS.map((field) => <EchoField key={field.key} label={field.label} value={draft.fields[field.key] ?? field.initialValue ?? ""} disabled={disabled} numeric onChange={(value) => onChange({ ...draft, fields: { ...draft.fields, [field.key]: value } })} />)}</CollapsibleContent></Collapsible>
      {candidates.length >= 100 && <p className="mb-3 text-xs text-muted-foreground">후보는 최대 100개까지 보관할 수 있습니다.</p>}
      {!candidates.length ? <WuwaEmpty>보유 에코를 후보로 추가하면 부옵션을 비교하고 5개 슬롯에 장착할 수 있습니다.</WuwaEmpty> : <div className="grid min-w-0 gap-3 sm:grid-cols-2">{candidates.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE).map((row, offset) => {
        const index = (currentPage - 1) * PAGE_SIZE + offset;
        const echo = catalog.echoes.find((entry) => entry.id === row.echoId);
        const score = scoreEcho(row, draft.fields);
        const name = row.name || `이름 없는 후보 ${index + 1}`;
        const set = catalog.sonatas.find((entry) => entry.id === row.setId);
        const active = row.id && equipped.equipped.some((entry) => entry.candidate.id === row.id);
        return <article key={`${index}:${row.id ?? "legacy"}`} className="min-w-0 space-y-3 rounded-xl border p-3"><div className="flex min-w-0 items-center gap-3">{echo ? <WuwaIcon entity={echo} size={56} className="size-14 rounded-lg bg-muted" /> : <div className="flex size-14 shrink-0 items-center rounded-lg bg-muted p-1 text-center text-[10px] text-muted-foreground">도감 미연결</div>}<div className="min-w-0 flex-1"><h3 className="break-words text-sm font-semibold [overflow-wrap:anywhere]">{name}</h3><p className="mt-1 break-words text-xs text-muted-foreground">{set?.name ?? row.set ?? "소나타 미선택"}</p><p className="mt-1 text-xs">COST {echo?.cost ?? row.slot ?? "미확인"}</p></div></div>
          <div className="flex flex-wrap gap-2"><Badge variant="secondary">가중합 {scoreText(score.score)}</Badge>{active && <Badge>장착 중</Badge>}</div><p className="break-words text-xs text-muted-foreground">주 옵션: {row.main || "미입력"} · 역할: {row.role || "미입력"}</p>
          {score.errors.length > 0 && <p role="alert" className="text-xs text-destructive">수치 또는 가중치를 확인하세요.</p>}
          {(!row.id || candidates.filter((candidate) => candidate.id === row.id).length > 1) && <p className="text-xs text-muted-foreground">보관 식별자를 확인해야 합니다. 편집을 적용하면 장착할 수 있습니다.</p>}
          <div className="flex flex-wrap gap-2"><Button variant="outline" size="content" aria-label={`${name} 편집`} disabled={disabled} onClick={() => setEditing({ index })}><Pencil />편집</Button><Button variant="ghost" size="content" aria-label={`${name} 삭제`} disabled={disabled} className="text-destructive" onClick={() => updateTables({ echoCandidates: candidates.filter((_, candidateIndex) => candidateIndex !== index), equippedEchoes: (draft.tables.equippedEchoes ?? []).filter((entry) => !row.id || entry.candidateId !== row.id) })}><Trash2 />삭제</Button></div>
        </article>;
      })}</div>}
      {pageCount > 1 && <div className="mt-4"><PaginationControls page={currentPage} pageCount={pageCount} total={candidates.length} onPageChange={setPage} label="에코 후보" /></div>}
    </WuwaPanel>
    <WuwaPanel title="에코 장착" description="최대 5개 슬롯 · 총 COST 12 이하. 같은 종류의 에코는 소나타 효과가 중복 적용되지 않습니다.">
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">{[1, 2, 3, 4, 5].map((slot) => {
        const slotKey = String(slot);
        const currentId = draft.tables.equippedEchoes?.find((row) => row.slot === slotKey)?.candidateId ?? "";
        const options = candidates.flatMap((row) => {
          const echo = catalog.echoes.find((entry) => entry.id === row.echoId);
          if (!row.id || !echo || candidates.filter((candidate) => candidate.id === row.id).length > 1) return [];
          const assignedElsewhere = equipped.equipped.some((entry) => entry.slot !== slotKey && (entry.candidate.id === row.id || entry.echo.id === echo.id));
          return [{ value: row.id, label: row.name || echo.name, description: `COST ${echo.cost} · 가중합 ${scoreText(scoreEcho(row, draft.fields).score)}`, icon: <WuwaIcon entity={echo} size={24} className="size-6" />, disabled: assignedElsewhere }];
        });
        return <div key={slot} className="min-w-0 space-y-1.5"><Label className="text-xs text-muted-foreground">슬롯 {slot}{slot === 1 ? " · 메인 에코" : ""}</Label><SearchableSelect ariaLabel={`장착 슬롯 ${slot}`} value={currentId} disabled={disabled} placeholder="장착할 후보 선택" options={[{ value: "", label: "장착 해제" }, ...options, ...(currentId && !options.some((option) => option.value === currentId) ? [{ value: currentId, label: "확인이 필요한 장착 기록" }] : [])]} onValueChange={(candidateId) => updateTables({ equippedEchoes: [...(draft.tables.equippedEchoes ?? []).filter((row) => row.slot !== slotKey), ...(candidateId ? [{ slot: slotKey, candidateId }] : [])] })} /></div>;
      })}</div>
      <div className="mt-4 flex flex-wrap gap-2"><Badge variant={equipped.cost > 12 ? "destructive" : "secondary"}>총 COST {equipped.cost} / 12</Badge><Badge variant="outline">장착 {equipped.equipped.length} / 5</Badge></div>
      {equipped.errors.length > 0 && <div role="alert" className="mt-3 space-y-1 text-xs text-destructive">{equipped.errors.map((error) => <p key={error}>{error}</p>)}</div>}
      <div className="mt-4 space-y-3">{equipped.sets.map(({ sonata: set, count }) => <div key={set.id} className="min-w-0 rounded-xl border p-3"><div className="flex min-w-0 items-center gap-2"><WuwaIcon entity={set} size={32} className="size-8" /><p className="min-w-0 break-words text-sm font-medium">{set.name} · {count}개</p></div>{set.effects.map((effect) => <p key={effect.pieces} className={`mt-2 break-words text-xs leading-relaxed ${count >= effect.pieces ? "text-foreground" : "text-muted-foreground"}`}>{effect.pieces}세트 {count >= effect.pieces ? "활성" : "미활성"} · {effect.description}</p>)}</div>)}</div>
      <div className="mt-4 space-y-3 rounded-xl bg-muted/30 p-3"><WuwaChoice label="최적 후보 소나타 조건" value={sonata} onChange={setSonata} disabled={disabled} options={[{ value: "all", label: "소나타 제한 없음" }, ...catalog.sonatas.map((set) => ({ value: set.id, label: set.name }))]} />{suggestion ? <><p className="text-xs text-muted-foreground">서로 다른 에코 5개 · COST 12 이하 · 부옵션 가중합 {scoreText(suggestion.score)}. 세트 효과와 실제 피해량은 점수에 포함하지 않습니다.</p><Button variant="outline" size="content" disabled={disabled} onClick={() => updateTables({ equippedEchoes: suggestion.ids.map((candidateId, index) => ({ slot: String(index + 1), candidateId })) })}><Sparkles />가중합 최적 후보 장착</Button></> : <p className="text-xs text-muted-foreground">조건에 맞는 서로 다른 에코 5개를 구성할 수 없습니다. 도감·소나타·부옵션을 확인하고 후보를 더 추가하세요.</p>}</div>
    </WuwaPanel>
    <WuwaPanel title="에코 A/B 비교" description="같은 COST·주 옵션·역할끼리 비교하세요. 소나타가 다르면 세트 효과를 별도로 확인해야 합니다.">
      {candidates.length < 2 ? <WuwaEmpty>에코 후보를 2개 이상 추가하면 점수 차이와 비교 조건을 확인할 수 있습니다.</WuwaEmpty> : <><div className="grid gap-3 sm:grid-cols-2"><WuwaChoice label="비교 에코 A" value={String(leftIndex)} onChange={setLeft} disabled={disabled} options={candidateOptions} /><WuwaChoice label="비교 에코 B" value={String(rightIndex)} onChange={setRight} disabled={disabled} options={candidateOptions} /></div>{comparison && <div className="mt-4 space-y-3"><p className="text-sm tabular-nums">A {scoreText(comparison.left.score)} · B {scoreText(comparison.right.score)} · B − A <strong>{scoreText(comparison.delta)}</strong></p>{leftIndex === rightIndex && <p className="text-xs text-muted-foreground">같은 후보를 선택했습니다.</p>}<div role="status" className="space-y-1 text-xs text-muted-foreground">{comparison.warnings.map((warning) => <p key={warning}>{warning}</p>)}</div>{[...new Set([...comparison.left.errors, ...comparison.right.errors])].map((error) => <p key={error} role="alert" className="text-xs text-destructive">{error}</p>)}</div>}</>}
    </WuwaPanel>
    {editing && <CandidateEditor key={editing.index ?? "new"} catalog={catalog} initial={editing.index === undefined ? undefined : candidates[editing.index]} fields={draft.fields} disabled={disabled} onSave={save} onClose={() => setEditing(undefined)} />}
  </div>;
}
