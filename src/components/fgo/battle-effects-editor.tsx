"use client";

import type { ComponentType } from "react";
import { FgoNumber, FgoSelect } from "./primitives";
import type { FgoBattleData, FgoBattleSetup, FgoBattleSkill, FgoBattleSkillUse } from "@/modules/fgo/battle-types";
import { battleEffectValue, selectedBattleSkills } from "@/modules/fgo/battle-effects";

export type BattleEffectSettings = Pick<FgoBattleSetup, "automaticEffects" | "ceLimit" | "skillUses" | "hpPercent" | "npCard">;
const selectClass = "grid min-w-0 gap-1.5 text-xs text-muted-foreground";
function Labeled(props: Parameters<typeof FgoSelect>[0]) { return <div className={selectClass}><span>{props.label}</span><FgoSelect {...props} /></div>; }
const effectText = (skill: FgoBattleSkill, setup: FgoBattleSetup, level: number) => skill.effects.map((effect) => `${effect.label}${effect.card ? ` (${effect.card})` : ""} ${battleEffectValue(effect, setup, level)}${effect.kind === "flatDamage" ? "" : "%"}`).join(" · ");
export function BattleEffectsEditor({ data, setup, settings, onChange, prefix = "", NumberControl = FgoNumber }: { data: FgoBattleData; setup: FgoBattleSetup; settings: BattleEffectSettings; onChange: (patch: BattleEffectSettings) => void; prefix?: string; NumberControl?: ComponentType<Parameters<typeof FgoNumber>[0]> }) {
  const skills = data.servant.skills?.filter((skill) => skill.source === "skill") ?? [];
  const uses = settings.skillUses ?? [];
  function updateUse(slot: number, patch: Partial<FgoBattleSkillUse> | null) {
    const inSlot = skills.filter((skill) => skill.slot === slot);
    const previous = uses.find((use) => inSlot.some((skill) => skill.id === use.skillId));
    const rest = uses.filter((use) => !inSlot.some((skill) => skill.id === use.skillId));
    onChange({ skillUses: patch ? [...rest, { skillId: inSlot[0].id, turn: 1, level: Math.min(10, inSlot[0].levels), ...previous, ...patch }] : rest });
  }
  const np = data.servant.noblePhantasms.find((np) => np.id === setup.npId);
  return <section aria-label={`${prefix}자동 효과 설정`} className="min-w-0 space-y-3 rounded-xl border p-3">
    <h3 className="text-sm font-medium">{prefix}원본 효과 적용</h3>
    <div className="grid min-w-0 gap-3 sm:grid-cols-2">
      <Labeled label={`${prefix}원본 효과 계산`} value={settings.automaticEffects ? "auto" : "manual"} onChange={(value) => onChange({ automaticEffects: value === "auto" })} options={[{ value: "manual", label: "수동 합계만 적용 (기존 입력 호환)" }, { value: "auto", label: "지원 효과 자동 + 추가 수동 입력" }]} />
      {data.equip && <Labeled label={`${prefix}예장 해방 상태`} value={String(settings.ceLimit ?? 0)} options={[{ value: "0", label: "일반 효과" }, { value: "4", label: "최대해방 효과" }]} onChange={(value) => onChange({ ceLimit: Number(value) as 0 | 4 })} />}
      {np?.hpScaling && <><Labeled label={`${prefix}현재 HP 비율 확인`} value={settings.hpPercent === undefined ? "unknown" : "known"} options={[{ value: "unknown", label: "미확인 · 계산 중단" }, { value: "known", label: "직접 확인한 HP 비율" }]} onChange={(value) => onChange({ hpPercent: value === "known" ? 100 : undefined })} />{settings.hpPercent !== undefined && <NumberControl label={`${prefix}현재 HP 비율 (%)`} value={settings.hpPercent} max={100} onChange={(value) => onChange({ hpPercent: value })} />}</>}
      <Labeled label={`${prefix}보구 카드 변경`} value={settings.npCard ?? "source"} options={[{ value: "source", label: "선택한 보구 원본 카드" }, ...["arts", "buster", "quick"].map((value) => ({ value, label: `${value} · 게임에서 변경 확인` }))]} onChange={(value) => onChange({ npCard: value === "source" ? undefined : value as FgoBattleSetup["npCard"] })} />
    </div>
    <p className="text-xs leading-relaxed text-muted-foreground">자동 적용을 켜면 아래 확정 효과를 계산합니다. 턴별 버프·충전과 시작 NP에는 자동 효과를 제외한 추가분만 입력하세요. 기존 저장 입력은 수동 방식을 유지합니다. 대상 지정 스킬은 현재 공격자에게 사용한 것으로 봅니다. 버전의 강화·개방 여부와 카드 변경은 직접 확인하세요.</p>
    {settings.automaticEffects && <>
      {[...new Set(skills.map((skill) => skill.slot))].sort().map((slot) => {
        const choices = skills.filter((skill) => skill.slot === slot);
        const use = uses.find((use) => choices.some((skill) => skill.id === use.skillId));
        const selected = choices.find((skill) => skill.id === use?.skillId);
        return <div key={slot} className="min-w-0 space-y-2 rounded-lg bg-muted/30 p-3">
          <div className="grid min-w-0 gap-3 sm:grid-cols-3">
            <Labeled label={`${prefix}스킬 ${slot} 버전`} value={String(use?.skillId ?? 0)} options={[{ value: "0", label: "사용하지 않음" }, ...choices.map((skill) => ({ value: String(skill.id), label: `${skill.name} · #${skill.id}` }))]} onChange={(value) => updateUse(slot, Number(value) ? { skillId: Number(value), level: Math.min(10, choices.find((skill) => skill.id === Number(value))!.levels) } : null)} />
            {use && selected && <><Labeled label={`${prefix}스킬 ${slot} 사용 턴`} value={String(use.turn)} options={[1, 2, 3].map((value) => ({ value: String(value), label: `${value}턴` }))} onChange={(value) => updateUse(slot, { turn: Number(value) })} /><Labeled label={`${prefix}스킬 ${slot} 레벨`} value={String(use.level)} options={Array.from({ length: selected.levels }, (_, index) => ({ value: String(index + 1), label: `Lv.${index + 1}` }))} onChange={(value) => updateUse(slot, { level: Number(value) })} /></>}
          </div>
          {selected && use && <><p className="break-words text-xs">자동: {effectText(selected, setup, use.level) || "이 스킬의 자동 적용 효과 없음"}</p>{selected.warnings.length > 0 && <p className="break-words text-xs text-muted-foreground">미적용: {selected.warnings.join(" / ")}</p>}</>}
        </div>;
      })}
      {selectedBattleSkills(setup).filter((skill) => skill.source !== "skill").map((skill) => <div key={`${skill.source}:${skill.id}`} className="min-w-0 space-y-1 text-xs"><p className="break-words">{skill.source === "equip" ? "예장" : "패시브"} · {skill.name}: {effectText(skill, setup, 1) || "자동 적용 효과 없음"}</p>{skill.warnings.length > 0 && <p className="break-words text-muted-foreground">미적용: {skill.warnings.join(" / ")}</p>}</div>)}
      {(np?.effects ?? []).map((effect) => <p key={effect.id} className="break-words text-xs">보구 {effect.timing === "before" ? "피해 전" : "피해 후"}: {effect.label} {battleEffectValue(effect, setup)}{effect.kind === "flatDamage" ? "" : "%"}{effect.card ? ` (${effect.card})` : ""}</p>)}
      <p className="text-xs text-muted-foreground">특성·확률·횟수 제한·스크립트·적 대상 디버프는 자동으로 가정하지 않습니다. 미적용 목록을 확인해 추가 수동 수치에 반영하세요. 조건을 알 수 없는 적 방어·무효 효과는 결과를 보장할 수 없습니다.</p>
    </>}
  </section>;
}
