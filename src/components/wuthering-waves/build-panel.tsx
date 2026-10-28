"use client";

import { useState } from "react";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { StructuredListEditor } from "@/components/ui/structured-list-editor";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from "@/components/ui/alert-dialog";
import { RECORD_STATUS_LABELS, type GameRecordInput } from "@/modules/game-hub/types";
import type { WuwaCatalog, WuwaCharacter } from "@/modules/wuthering-waves/catalog-types";
import { WUWA_ELEMENTS, WUWA_WEAPON_TYPES } from "@/modules/wuthering-waves/catalog-labels";
import { WuwaChoice, WuwaIcon, WuwaNumberField, WuwaPanel } from "./primitives";

export function WuwaBuildPanel({ catalog, draft, onChange, disabled = false }: { catalog: WuwaCatalog; draft: GameRecordInput; onChange: (next: GameRecordInput) => void; disabled?: boolean }) {
  const [pendingCharacter, setPendingCharacter] = useState<WuwaCharacter | null>(null);
  const character = catalog.characters.find((entry) => entry.id === draft.fields.resonatorId);
  const weapon = catalog.weapons.find((entry) => entry.id === draft.fields.weaponId);
  const chain = draft.fields.chain ?? "";
  const recognizedChain = /^[0-6]$/.test(chain);
  const field = (key: string, value: string) => onChange({ ...draft, fields: { ...draft.fields, [key]: value } });
  const characters = catalog.characters.map((entry) => ({ value: entry.id, label: entry.name, description: `${WUWA_ELEMENTS[entry.elementId]} · ${WUWA_WEAPON_TYPES[entry.weaponType]}`, keywords: [entry.englishName ?? ""], icon: <WuwaIcon entity={entry} size={28} className="size-7" /> }));
  function chooseCharacter(next: WuwaCharacter) {
    const incompatibleWeapon = weapon !== undefined && weapon.weaponType !== next.weaponType;
    onChange({ ...draft, fields: { ...draft.fields, resonatorId: next.id, resonator: next.name, ...(incompatibleWeapon ? { weaponId: "", weapon: "", weaponLevel: "1", weaponRank: "1", weaponPhase: "0", targetWeaponPhase: "0" } : {}) }, tables: { ...draft.tables, skillTargets: [], nodeTargets: [], teamMembers: [{ resonatorId: next.id, role: "주력 공명자" }, ...(draft.tables.teamMembers ?? []).filter((row) => row.resonatorId !== character?.id && row.resonatorId !== next.id).slice(0, 2)] } });
    setPendingCharacter(null);
  }
  return <div className="space-y-4">
    <WuwaPanel title="공명자 빌드" description="도감에서 공명자와 무기를 선택하고 나만의 세팅을 기록하세요.">
      <div className="mb-4 flex flex-wrap items-center gap-4 rounded-xl bg-teal-500/5 p-3">
        {character && <WuwaIcon entity={character} size={88} className="size-20 rounded-xl bg-background" />}
        <div className="min-w-0 flex-1"><p data-wuwa-build-name className="break-words text-lg font-semibold">{character?.name || draft.fields.resonator || "공명자를 선택하세요"}</p><p data-wuwa-build-meta className="text-xs text-muted-foreground">{character ? `${WUWA_ELEMENTS[character.elementId]} · ${WUWA_WEAPON_TYPES[character.weaponType]} · ${character.rarity}성` : "기존 텍스트 기록도 그대로 보존됩니다."}</p></div>
        {weapon && <div className="flex w-full min-w-0 items-center gap-2 border-t pt-2 sm:w-auto sm:border-0 sm:pt-0"><WuwaIcon entity={weapon} size={56} className="size-14" /><span className="max-w-40 break-words text-xs">{weapon.name}</span></div>}
      </div>
      <div className="grid min-w-0 gap-4 sm:grid-cols-2">
        <div className="space-y-1.5"><Label htmlFor="wuwa-build-title">빌드 이름</Label><Input id="wuwa-build-title" value={draft.title} maxLength={120} disabled={disabled} onChange={(event) => onChange({ ...draft, title: event.target.value })} /></div>
        <WuwaChoice label="빌드 상태" value={draft.status} onChange={(value) => onChange({ ...draft, status: value as GameRecordInput["status"] })} options={Object.entries(RECORD_STATUS_LABELS).map(([value, label]) => ({ value, label }))} disabled={disabled} />
        <div className="min-w-0 space-y-1.5"><Label htmlFor="wuwa-character">공명자 선택</Label><SearchableSelect id="wuwa-character" ariaLabel="공명자 선택" options={characters} value={character?.id ?? ""} disabled={disabled} searchPlaceholder="공명자 검색" onValueChange={(id) => { const next = catalog.characters.find((entry) => entry.id === id)!; if (next.id === character?.id) return; if (character) setPendingCharacter(next); else chooseCharacter(next); }} /></div>
        <div className="min-w-0 space-y-1.5"><Label htmlFor="wuwa-weapon">무기 선택</Label><SearchableSelect id="wuwa-weapon" ariaLabel="무기 선택" value={weapon?.id ?? ""} options={[{ value: "", label: "선택 안 함" }, ...catalog.weapons.filter((entry) => !character || entry.weaponType === character.weaponType).map((entry) => ({ value: entry.id, label: entry.name, description: `${entry.rarity}성 · ${WUWA_WEAPON_TYPES[entry.weaponType]}`, icon: <WuwaIcon entity={entry} size={28} className="size-7" /> }))]} disabled={disabled} searchPlaceholder="무기 검색" onValueChange={(id) => { const next = catalog.weapons.find((entry) => entry.id === id); onChange({ ...draft, fields: { ...draft.fields, weaponId: id, weapon: next?.name ?? "", ...(id !== draft.fields.weaponId ? { weaponLevel: "1", weaponRank: "1", weaponPhase: "0", targetWeaponPhase: "0" } : {}) } }); }} />{!weapon && draft.fields.weapon && <p className="whitespace-pre-wrap break-words text-xs text-muted-foreground [overflow-wrap:anywhere]">기존 무기 기록: {draft.fields.weapon}</p>}<p className="text-xs text-muted-foreground">다른 무기를 선택하면 무기 레벨·공명·돌파 목표를 초기화합니다.</p></div>
        <WuwaNumberField label="공명자 레벨" value={Number(draft.fields.level || 1)} min={1} max={90} disabled={disabled} onChange={(value) => field("level", String(value))} />
        <div className="min-w-0 space-y-1.5"><WuwaChoice label="공명 체인" value={recognizedChain ? chain : "unconfirmed"} options={[...(!recognizedChain ? [{ value: "unconfirmed", label: chain ? "기존 기록 확인" : "단계 선택" }] : []), ...Array.from({ length: 7 }, (_, i) => ({ value: String(i), label: `${i}단계` }))]} disabled={disabled} onChange={(value) => { if (/^[0-6]$/.test(value)) field("chain", value); }} />{!recognizedChain && chain && <p className="whitespace-pre-wrap break-words text-xs text-muted-foreground [overflow-wrap:anywhere]">기존 공명 체인 기록: {chain}</p>}</div>
        <WuwaNumberField label="무기 레벨" value={Number(draft.fields.weaponLevel || 1)} min={1} max={weapon ? Math.max(...weapon.ascensions.map((phase) => phase.maxLevel)) : 90} disabled={disabled} onChange={(value) => field("weaponLevel", String(value))} />
        <WuwaNumberField label="무기 공명 단계" value={Number(draft.fields.weaponRank || 1)} min={1} max={5} disabled={disabled} onChange={(value) => field("weaponRank", String(value))} />
        <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="wuwa-role">팀 역할 · 목표</Label><Textarea id="wuwa-role" value={draft.fields.role ?? ""} maxLength={4000} disabled={disabled} onChange={(event) => field("role", event.target.value)} placeholder="주력 딜러 / 서포터 / 목표 콘텐츠" /></div>
      </div>
    </WuwaPanel>
    <WuwaPanel title="팀 구성" description="최대 세 공명자의 역할과 교대 순서를 정리하세요.">
      <div className="grid gap-4 lg:grid-cols-3">{[0, 1, 2].map((index) => {
        const row = draft.tables.teamMembers?.[index] ?? {};
        const selected = catalog.characters.find((entry) => entry.id === row.resonatorId);
        const update = (key: string, value: string) => { const rows = [0, 1, 2].map((i) => ({ ...(draft.tables.teamMembers?.[i] ?? {}) })); rows[index][key] = value; onChange({ ...draft, tables: { ...draft.tables, teamMembers: rows } }); };
        return <div key={index} className="min-w-0 space-y-3 rounded-xl border p-3">{selected && <WuwaIcon entity={selected} size={64} className="mx-auto size-16" />}<SearchableSelect ariaLabel={`팀 ${index + 1} 공명자`} placeholder={`팀 ${index + 1} 공명자`} options={[{ value: "", label: "빈 자리" }, ...characters.map((entry) => ({ ...entry, disabled: entry.value !== row.resonatorId && (draft.tables.teamMembers ?? []).some((member) => member.resonatorId === entry.value) }))]} value={row.resonatorId || ""} disabled={disabled} onValueChange={(value) => update("resonatorId", value)} /><Input aria-label={`팀 ${index + 1} 역할`} placeholder="역할 · 반주 연결" maxLength={4000} value={row.role ?? ""} disabled={disabled} onChange={(event) => update("role", event.target.value)} /></div>;
      })}</div>
      {draft.fields.team && <p className="mt-3 whitespace-pre-wrap break-words text-xs text-muted-foreground">기존 팀 메모: {draft.fields.team}</p>}
    </WuwaPanel>
    <WuwaPanel title="팀 로테이션" description="교대·변주·반주와 스킬 순서를 기록하세요. 실제 전투 피해량을 자동 추정하지 않습니다.">
      <StructuredListEditor rowLabel="로테이션 단계" columns={[{ key: "order", label: "순서" }, { key: "actor", label: "공명자" }, { key: "action", label: "행동 · 조건", multiline: true }]} value={draft.tables.rotation ?? []} disabled={disabled} onChange={(rows) => onChange({ ...draft, tables: { ...draft.tables, rotation: rows } })} />
    </WuwaPanel>
    <WuwaPanel title="공략 메모"><Textarea aria-label="빌드 공략 메모" value={draft.notes} maxLength={20000} className="min-h-32" disabled={disabled} onChange={(event) => onChange({ ...draft, notes: event.target.value })} />{draft.fields.stats && <p className="mt-3 whitespace-pre-wrap text-xs text-muted-foreground">기존 능력치 메모: {draft.fields.stats}</p>}</WuwaPanel>
    <AlertDialog open={!!pendingCharacter} onOpenChange={(open) => { if (!open) setPendingCharacter(null); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>공명자를 변경할까요?</AlertDialogTitle><AlertDialogDescription>기존 스킬·특성 육성 목표와 사용할 수 없는 무기 선택이 초기화됩니다. 에코와 메모는 유지합니다.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>취소</AlertDialogCancel><AlertDialogAction onClick={() => { if (pendingCharacter) chooseCharacter(pendingCharacter); }}>공명자 변경</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
}
