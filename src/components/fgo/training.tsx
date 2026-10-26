"use client";

import { Checkbox } from "@/components/ui/checkbox";
import type { FgoOwnedEquip, FgoOwnedServant } from "@/modules/fgo/types";
import { defaultFgoEquipTraining, defaultFgoServantTraining } from "@/modules/fgo/training-types";
import { FgoNumber, FgoSelect } from "./primitives";

export function FgoServantTrainingEditor({ owned, disabled, onChange }: { owned: FgoOwnedServant; disabled: boolean; onChange: (owned: FgoOwnedServant) => void }) {
  const training = owned.training ?? defaultFgoServantTraining();
  const change = (patch: Partial<typeof training>) => onChange({ ...owned, training: { ...training, ...patch }, targetLevel: owned.targetLevel ?? owned.level });
  return <section className="space-y-3 rounded-xl bg-muted/35 p-3" aria-label="서번트 EXP·성배 설정">
    <h4 className="text-sm font-medium">레벨 EXP · 성배전림</h4>
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      <FgoNumber label="목표 서번트 레벨" value={owned.targetLevel ?? owned.level} max={120} disabled={disabled} onChange={(targetLevel) => onChange({ ...owned, targetLevel: Math.max(owned.level, targetLevel) })} />
      <FgoNumber label="현재 레벨에서 얻은 EXP" value={training.expProgress} disabled={disabled} onChange={(expProgress) => change({ expProgress })} />
      <FgoNumber label="이미 사용한 성배" value={training.grails} max={20} disabled={disabled} onChange={(grails) => change({ grails })} />
      <label className="grid min-w-0 gap-1.5 text-xs text-muted-foreground"><span>종화 등급</span><FgoSelect label="종화 등급" value={String(training.cardRarity)} disabled={disabled} onChange={(value) => change({ cardRarity: Number(value) as 4 | 5 })} options={[{ value: "5", label: "★5 · 81,000 EXP" }, { value: "4", label: "★4 · 27,000 EXP" }]} /></label>
      <FgoNumber label="한 번에 합성할 종화" value={training.batchSize} max={20} disabled={disabled} onChange={(batchSize) => change({ batchSize: Math.max(1, batchSize) })} />
    </div>
    <label className="flex items-center gap-2 text-sm"><Checkbox checked={training.sameClass} disabled={disabled} onCheckedChange={(value) => change({ sameClass: value === true })} />동일 클래스·ALL 종화 (EXP 1.2배)</label>
    <p className="text-xs leading-relaxed text-muted-foreground">현재 EXP는 레벨 도달 후 추가로 얻은 양입니다. 목표에 맞춰 아래 영기재림도 지정해 주세요. 재림·성배 상한마다 넘친 EXP는 버리고 합성 장수에 따라 QP를 계산합니다. 대성공·극대성공·강화 할인은 제외합니다.</p>
  </section>;
}

export function FgoEquipTrainingEditor({ owned, disabled, onChange }: { owned: FgoOwnedEquip; disabled: boolean; onChange: (owned: FgoOwnedEquip) => void }) {
  const training = owned.training ?? defaultFgoEquipTraining(owned.limitBreak);
  const change = (patch: Partial<typeof training>) => {
    const next = { ...training, ...patch };
    onChange({ ...owned, training: next, limitBreak: next.limitBreakCount === 4, targetLevel: owned.targetLevel ?? owned.level });
  };
  return <section className="mt-4 space-y-3 border-t pt-4" aria-label="개념예장 EXP·QP 설정">
    <h4 className="text-sm font-medium">개념예장 강화 계획</h4>
    <div className="grid grid-cols-2 gap-3">
      <FgoNumber label="목표 예장 레벨" value={owned.targetLevel ?? owned.level} max={100} disabled={disabled} onChange={(targetLevel) => onChange({ ...owned, targetLevel: Math.max(owned.level, targetLevel) })} />
      <label className="grid min-w-0 gap-1.5 text-xs text-muted-foreground"><span>해방 횟수</span><FgoSelect label="예장 해방 횟수" value={String(training.limitBreakCount)} disabled={disabled} onChange={(value) => change({ limitBreakCount: Number(value) })} options={Array.from({ length: 5 }, (_, value) => ({ value: String(value), label: value === 4 ? "4회 · 최대 해방 (MLB)" : `${value}회` }))} /></label>
      <FgoNumber label="예장 현재 레벨에서 얻은 EXP" value={training.expProgress} disabled={disabled} onChange={(expProgress) => change({ expProgress })} />
      <FgoNumber label="예장 재료 1장당 EXP" value={training.materialExp} disabled={disabled} onChange={(materialExp) => change({ materialExp: Math.max(1, materialExp) })} />
    </div>
    <label className="flex items-center gap-2 text-sm"><Checkbox checked={training.qpPerFeed !== null} disabled={disabled} onCheckedChange={(value) => change({ qpPerFeed: value === true ? 0 : null })} />직접 확인한 QP로 추정</label>
    {training.qpPerFeed !== null && <FgoNumber label="예장 재료 1장당 예상 QP" value={training.qpPerFeed} disabled={disabled} onChange={(qpPerFeed) => change({ qpPerFeed })} />}
    <p className="text-xs leading-relaxed text-muted-foreground">실제 예장의 레벨별 EXP·해방 상한으로 계산합니다. 재료 EXP에는 경험치 예장이나 CE 폭탄의 누적 EXP를 입력하세요. QP는 합성 당시 레벨·장수에 따라 바뀌므로 직접 확인한 단가를 입력한 경우에만 추정 합계를 표시합니다. 대성공·폭탄 제작비·해방용 중복 예장 비용은 제외합니다.</p>
  </section>;
}
