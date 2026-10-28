"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import type { GameRecordInput } from "@/modules/game-hub/types";
import type { WuwaCatalog } from "@/modules/wuthering-waves/catalog-types";
import { planWuwaTraining } from "@/modules/wuthering-waves/planning";
import { WuwaChoice, WuwaEmpty, WuwaIcon, WuwaNumberField, WuwaPanel } from "./primitives";

export function WuwaTrainingPanel({ catalog, draft, onChange, disabled = false }: { catalog: WuwaCatalog; draft: GameRecordInput; onChange: (next: GameRecordInput) => void; disabled?: boolean }) {
  const plan = planWuwaTraining(catalog, draft);
  const field = (key: string, value: string) => onChange({ ...draft, fields: { ...draft.fields, [key]: value } });
  const table = (key: string, rows: Record<string, string>[]) => onChange({ ...draft, tables: { ...draft.tables, [key]: rows } });
  if (!plan.character) return <WuwaEmpty>먼저 내 빌드에서 도감의 공명자를 선택하세요. 기존 기록은 공명자를 연결하면 육성 계획에 사용할 수 있습니다.</WuwaEmpty>;
  return <div className="space-y-4">
    <WuwaPanel title="돌파 목표" description="현재 완료한 단계와 목표 단계를 선택하면 그 사이에 필요한 재료를 합산합니다.">
      <div className="flex items-center gap-3 pb-4"><WuwaIcon entity={plan.character} size={64} className="size-16" /><div><p className="font-medium">{plan.character.name}</p><p className="text-xs text-muted-foreground">{draft.title}</p></div>{plan.weapon && <WuwaIcon entity={plan.weapon} size={56} className="ml-auto size-14" />}</div>
      <div className="grid gap-4 sm:grid-cols-2">{[{ entity: plan.character, label: "공명자", current: "phase", target: "targetPhase" }, ...(plan.weapon ? [{ entity: plan.weapon, label: "무기", current: "weaponPhase", target: "targetWeaponPhase" }] : [])].map(({ entity, label, current, target }) => {
        const options = entity.ascensions.map((entry) => ({ value: String(entry.phase), label: `${entry.phase}단계 · 최대 Lv.${entry.maxLevel}` }));
        return <div key={label} className="space-y-3 rounded-xl border p-3"><p className="text-sm font-medium">{label} 돌파</p><WuwaChoice label={`${label} 현재 돌파`} value={draft.fields[current] || "0"} options={options} disabled={disabled} onChange={(value) => { onChange({ ...draft, fields: { ...draft.fields, [current]: value, [target]: String(Math.max(Number(value), Number(draft.fields[target] || 0))) } }); }} /><WuwaChoice label={`${label} 목표 돌파`} value={draft.fields[target] || draft.fields[current] || "0"} options={options.filter((option) => Number(option.value) >= Number(draft.fields[current] || 0))} disabled={disabled} onChange={(value) => field(target, value)} /></div>;
      })}</div>
    </WuwaPanel>
    <WuwaPanel title="스킬 목표" description="현재 레벨에서 목표 레벨까지의 강화 재료를 계산합니다. 실제 강화 가능 여부는 공명자 돌파 단계도 확인하세요.">
      <div className="space-y-3">{plan.character.skills.filter((skill) => skill.levelCosts.length > 0).map((skill) => {
        const row = draft.tables.skillTargets?.find((entry) => entry.skillId === skill.id);
        const update = (key: string, value: number) => table("skillTargets", [...(draft.tables.skillTargets ?? []).filter((entry) => entry.skillId !== skill.id), { skillId: skill.id, current: row?.current || "1", target: row?.target || "1", [key]: String(value) }]);
        return <div key={skill.id} className="grid min-w-0 gap-3 rounded-xl border p-3 sm:grid-cols-[minmax(0,1fr)_100px_100px]"><p className="self-center break-words text-sm font-medium">{skill.name}</p><WuwaNumberField label={`${skill.name} 현재`} value={Number(row?.current || 1)} min={1} max={10} disabled={disabled} onChange={(value) => update("current", value)} /><WuwaNumberField label={`${skill.name} 목표`} value={Number(row?.target || 1)} min={1} max={10} disabled={disabled} onChange={(value) => update("target", value)} /></div>;
      })}</div>
    </WuwaPanel>
    {!!plan.character.nodeCosts?.length && <WuwaPanel title="특성 해금" description="아직 해금하지 않았고 앞으로 해금할 특성만 선택하세요."><div className="grid gap-3 sm:grid-cols-2">{plan.character.nodeCosts.map((node, index) => <Label key={node.id} className="flex items-start gap-3 rounded-xl border p-3 text-sm"><Checkbox aria-label={`특성 ${index + 1} ${node.name}`} checked={(draft.tables.nodeTargets ?? []).some((row) => row.nodeId === node.id)} disabled={disabled} onCheckedChange={(checked) => table("nodeTargets", checked ? [...(draft.tables.nodeTargets ?? []), { nodeId: node.id }] : (draft.tables.nodeTargets ?? []).filter((row) => row.nodeId !== node.id))} /><span className="min-w-0 break-words">{node.name}<span className="mt-1 block text-xs font-normal text-muted-foreground">{index + 1}번째 특성 · 재료 {Object.keys(node.cost).length}종</span></span></Label>)}</div></WuwaPanel>}
    <WuwaPanel title="필요 재료" description="이 빌드에 배정할 재료 수량을 입력하세요. 다른 빌드에 같은 재료를 다시 배정하지 않도록 주의하세요.">
      {plan.errors.length > 0 && <div role="alert" className="mb-4 space-y-1 rounded-xl bg-destructive/5 p-3 text-sm text-destructive">{plan.errors.map((error) => <p key={error}>{error}</p>)}</div>}
      {plan.needs.length === 0 ? <WuwaEmpty>돌파·스킬·특성 목표를 설정하면 필요한 재료가 나타납니다.</WuwaEmpty> : <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{plan.needs.map((need) => <div key={need.id} className="min-w-0 rounded-xl border p-3" data-wuwa-material>
        <div className="mb-3 flex items-center gap-2">{need.item && <WuwaIcon entity={need.item} size={48} className="size-12" />}<div className="min-w-0"><p className="break-words text-sm font-medium">{need.item?.name ?? need.id}</p><p className="text-xs text-muted-foreground">필요 {need.required.toLocaleString("ko-KR")}</p></div></div>
        <WuwaNumberField label={`${need.item?.name ?? need.id} 배정 수량`} value={need.owned} max={1_000_000_000} disabled={disabled} onChange={(value) => table("trainingInventory", [...(draft.tables.trainingInventory ?? []).filter((row) => row.itemId !== need.id), { itemId: need.id, owned: String(value) }])} />
        <p className={`mt-2 text-sm font-medium ${need.deficit ? "text-amber-700 dark:text-amber-300" : "text-teal-700 dark:text-teal-300"}`}>{plan.errors.length ? "입력 확인 필요" : need.deficit ? `부족 ${need.deficit.toLocaleString("ko-KR")}` : "준비 완료"}</p>
      </div>)}</div>}
      <p className="mt-4 text-xs leading-relaxed text-muted-foreground">계산 범위는 공명자·무기 돌파, 스킬 강화, 선택한 특성 해금입니다. 레벨 경험치·에코 강화 비용과 재료 합성은 포함하지 않습니다.</p>
    </WuwaPanel>
  </div>;
}
