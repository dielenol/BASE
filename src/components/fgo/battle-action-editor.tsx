"use client";

import { FgoSelect } from "./primitives";
import type { FgoBattleAction, FgoBattleTurn } from "@/modules/fgo/battle-types";
const cardOptions = [{ value: "np", label: "보구" }, { value: "arts", label: "Arts 일반 카드" }, { value: "buster", label: "Buster 일반 카드" }, { value: "quick", label: "Quick 일반 카드" }];
function Labeled(props: Parameters<typeof FgoSelect>[0]) { return <div className="grid min-w-0 gap-1.5 text-xs text-muted-foreground"><span>{props.label}</span><FgoSelect {...props} /></div>; }
export function BattleActionEditor({ turn, index, onChange, replacementName, mainName }: { turn: FgoBattleTurn; index: number; onChange: (patch: Partial<FgoBattleTurn>) => void; replacementName?: string; mainName: string }) {
  const prefix = `${index + 1}턴`;
  const actions = turn.actions ?? [{ kind: "np" as const, target: turn.target, critical: false }];
  const update = (actionIndex: number, patch: Partial<FgoBattleAction>) => onChange({ actions: actions.map((action, i) => i === actionIndex ? { ...action, ...patch } : action) });
  return <div className="min-w-0 space-y-3 rounded-lg bg-muted/30 p-3">
    <h4 className="text-sm font-medium">행동 순서</h4>
    <div className="grid min-w-0 gap-3 sm:grid-cols-2">
      {replacementName && <Labeled label={`${prefix} 공격자`} value={String(turn.attacker ?? 0)} options={[{ value: "0", label: `기본 · ${mainName}` }, { value: "1", label: `교체 · ${replacementName}` }]} onChange={(value) => onChange({ attacker: Number(value) })} />}
      <Labeled label={`${prefix} 선택 카드 수`} value={String(actions.length)} options={[1, 2, 3].map((value) => ({ value: String(value), label: `${value}장` }))} onChange={(value) => onChange({ actions: Array.from({ length: Number(value) }, (_, i) => actions[i] ?? { kind: "arts", target: turn.target, critical: false }) })} />
    </div>
    {actions.map((action, actionIndex) => <div key={actionIndex} className="grid min-w-0 gap-3 sm:grid-cols-3">
      <Labeled label={`${prefix} 카드 ${actionIndex + 1}`} value={action.kind} options={cardOptions} onChange={(value) => update(actionIndex, { kind: value as FgoBattleAction["kind"], critical: false })} />
      <Labeled label={`${prefix} 카드 ${actionIndex + 1} 대상`} value={String(action.target)} options={turn.enemies.map((enemy, i) => ({ value: String(i), label: `적 ${i + 1} · ${enemy.name}` }))} onChange={(value) => update(actionIndex, { target: Number(value) })} />
      {action.kind !== "np" && <Labeled label={`${prefix} 카드 ${actionIndex + 1} 크리티컬`} value={action.critical ? "yes" : "no"} options={[{ value: "no", label: "일반 타격" }, { value: "yes", label: "크리티컬 확정 가정" }]} onChange={(value) => update(actionIndex, { critical: value === "yes" })} />}
    </div>)}
    <p className="text-xs leading-relaxed text-muted-foreground">같은 공격자의 카드 최대 3장과 보구 1장을 순서대로 계산합니다. 3장이면 Extra Attack을 추가하고 Arts·Buster·Mighty 체인, 첫 카드 보너스, 크리티컬과 타수별 환급을 적용합니다. 턴별 수동 카드 성능·카드 내성은 모든 선택 카드에 공통 적용하며, 원본 자동 버프는 카드 색상을 구분합니다. 실제 카드 배분·스타 확률은 직접 확인하세요. 연속 일반 카드는 중간에 대상을 바꿀 수 없습니다. 거츠는 보구 뒤 또는 연속 일반 카드가 끝날 때 발동합니다.</p>
  </div>;
}
