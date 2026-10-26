"use client";

import type { ComponentType } from "react";
import type { FgoCatalog } from "@/modules/fgo/types";
import type { FgoBattleDraft } from "@/modules/fgo/battle-draft";
import type { FgoBattleData, FgoBattleSetup } from "@/modules/fgo/battle-types";
import { FgoError, FgoImage, FgoNumber, FgoSelect } from "./primitives";
import { BattleEffectsEditor } from "./battle-effects-editor";
export type BattleReplacement = NonNullable<FgoBattleDraft["replacement"]>;
export const createBattleReplacement = (servantId: number): BattleReplacement => ({ servantId, equipId: 0, level: 90, ceLevel: 1, npLevel: 1, npId: 0, fou: 1000, attackBonus: 0, overcharge: 1, initialGauge: 0, automaticEffects: true, ceLimit: 0, skillUses: [] });
function Labeled(props: Parameters<typeof FgoSelect>[0]) { return <div className="grid min-w-0 gap-1.5 text-xs text-muted-foreground"><span>{props.label}</span><FgoSelect {...props} /></div>; }
export function BattleReplacementEditor({ catalog, value, data, error, setup, onChange, onRetry, NumberControl = FgoNumber }: { catalog: FgoCatalog; value: BattleReplacement | null | undefined; data?: FgoBattleData; error?: string; setup: FgoBattleSetup | null; onChange: (next: BattleReplacement | null) => void; onRetry: () => void; NumberControl?: ComponentType<Parameters<typeof FgoNumber>[0]> }) {
  const servant = catalog.servants.find((servant) => servant.id === value?.servantId), equip = catalog.equips.find((equip) => equip.id === value?.equipId);
  const update = (patch: Partial<BattleReplacement>) => value && onChange({ ...value, ...patch });
  return <section aria-label="공격자 교체 설정" className="min-w-0 space-y-3 rounded-xl border p-3">
    <h3 className="text-sm font-medium">턴 시작 전 공격자 교체</h3>
    <Labeled label="교체 공격자 사용" value={value ? "yes" : "no"} options={[{ value: "no", label: "동일한 공격자 유지" }, { value: "yes", label: "추가 공격자 1명 설정" }]} onChange={(next) => onChange(next === "yes" ? createBattleReplacement(catalog.servants[0]?.id ?? 0) : null)} />
    {value && <>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2"><Labeled label="교체 서번트" value={String(value.servantId)} options={catalog.servants.map((servant) => ({ value: String(servant.id), label: `${servant.name} · ${servant.className}` }))} onChange={(servantId) => update({ servantId: Number(servantId), npId: 0, skillUses: [], npCard: undefined, hpPercent: undefined })} /><Labeled label="교체 개념예장" value={String(value.equipId)} options={[{ value: "0", label: "장착하지 않음" }, ...catalog.equips.map((equip) => ({ value: String(equip.id), label: equip.name }))]} onChange={(equipId) => update({ equipId: Number(equipId) })} /></div>
      <div className="flex flex-wrap items-center gap-3">{servant && <FgoImage src={servant.face} alt={`교체 ${servant.name}`} className="h-16 w-12 shrink-0 rounded-lg" />}{equip && <FgoImage src={equip.face} alt={`교체 ${equip.name}`} className="h-16 w-12 shrink-0 rounded-lg" />}<p className="min-w-0 break-words text-xs">{servant?.name} · {data?.servant.attribute}</p></div>
      {error && <FgoError message={error} onRetry={onRetry} />}
      {!data && !error && <p role="status" className="text-xs">교체 공격자 데이터 확인 중…</p>}
      {data && setup && <>
        <div className="grid min-w-0 gap-3 min-[400px]:grid-cols-2 xl:grid-cols-4">
          <NumberControl label="교체 서번트 레벨" value={Math.min(value.level, data.servant.atkGrowth.length)} max={data.servant.atkGrowth.length} onChange={(level) => update({ level })} />
          <NumberControl label="교체 포우 ATK" value={value.fou} max={2000} onChange={(fou) => update({ fou })} />
          <NumberControl label="교체 예장 레벨" value={Math.min(value.ceLevel, data.equip?.atkGrowth.length ?? 100)} max={data.equip?.atkGrowth.length ?? 100} disabled={!value.equipId} onChange={(ceLevel) => update({ ceLevel })} />
          <NumberControl label="교체 추가 고정 ATK" value={value.attackBonus} max={100000} onChange={(attackBonus) => update({ attackBonus })} />
          <Labeled label="교체 보구 레벨" value={String(value.npLevel)} options={[1, 2, 3, 4, 5].map((np) => ({ value: String(np), label: `NP ${np}` }))} onChange={(npLevel) => update({ npLevel: Number(npLevel) })} />
          <Labeled label="교체 보구 버전" value={String(setup.npId)} options={data.servant.noblePhantasms.map((np) => ({ value: String(np.id), label: `${np.name} · #${np.id}${np.supported ? "" : " · 미지원"}` }))} onChange={(npId) => update({ npId: Number(npId) })} />
          <Labeled label="교체 오버차지" value={String(value.overcharge)} options={[1, 2, 3, 4, 5].map((oc) => ({ value: String(oc), label: `${oc}단계` }))} onChange={(overcharge) => update({ overcharge: Number(overcharge) })} />
          <NumberControl label="교체 시작 NP (%) · 자동 효과 제외" value={value.initialGauge} max={300} onChange={(initialGauge) => update({ initialGauge })} />
        </div>
        {data.servant.noblePhantasms.find((np) => np.id === setup.npId)?.warnings.map((warning) => <p key={warning} className="break-words text-xs text-muted-foreground">{warning}</p>)}
        <BattleEffectsEditor data={data} setup={setup} settings={value} onChange={update} prefix="교체 " NumberControl={NumberControl} />
      </>}
      <p className="text-xs leading-relaxed text-muted-foreground">각 턴에서 공격자를 선택하면 실제 ATK·보구·예장·스킬·NP 게이지를 전환합니다. 두 공격자의 게이지와 자기 버프는 별도로 유지하며 대기 중 버프의 남은 턴은 줄이지 않습니다. 교체 스킬의 횟수·사용 가능 여부와 다른 파티원의 버프 전달은 직접 확인하세요. 턴 중 교대·사망 교대와 전체 6인 파티 행동은 계산하지 않습니다.</p>
    </>}
  </section>;
}
