"use client";

import { useId, useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { calculatePreciseClash, clashAttackRemainder, clashSideFromSkill, DEFAULT_LIMBUS_CLASH_RULES, LIMBUS_CLASH_LIMITS, type LimbusClashCoin, type LimbusClashRules, type PreciseClashSide } from "@/modules/limbus/clash";
import { sinnerName, type LimbusCatalog, type LimbusSkill } from "@/modules/limbus/types";

type Props = { catalog: LimbusCatalog };
type SkillOption = { value: string; label: string; description: string; keywords: string[]; skill: LimbusSkill; stage: number };
type EditableSide = { side: PreciseClashSide; commonPower: number; source?: SkillOption };
const percentage = (value: number) => value > 0 && value < 0.000001 ? "<0.0001%" : `${(value * 100).toFixed(2)}%`;
const panel = "min-w-0 space-y-4 rounded-xl border bg-card p-4";
const fieldGrid = "grid min-w-0 grid-cols-2 items-start gap-3";

function NumberField({ label, value, onChange, min = 0, max = 100, optional = false, step = 1 }: { label: string; value: number | undefined; onChange: (value: number | undefined) => void; min?: number; max?: number; optional?: boolean; step?: number }) {
  const id = useId();
  const [draft, setDraft] = useState({ value, text: value === undefined ? "" : String(value) });
  const text = draft.value === value ? draft.text : value === undefined ? "" : String(value);
  const parsed = Number(text);
  const valid = text === "" ? optional : Number.isFinite(parsed) && parsed >= min && parsed <= max && Math.abs(parsed / step - Math.round(parsed / step)) < 1e-7;
  return <div className="min-w-0 space-y-2">
    <Label htmlFor={id} className="min-h-10 items-end break-words leading-snug sm:min-h-8">{label}</Label>
    <Input id={id} type="number" inputMode={min < 0 ? "text" : step < 1 ? "decimal" : "numeric"} min={min} max={max} step={step} value={text} placeholder={optional ? "미지정" : undefined} aria-invalid={!valid} onBlur={() => { if (!valid) setDraft({ value, text: value === undefined ? "" : String(value) }); }} onChange={(event) => {
      const nextText = event.target.value;
      const next = Number(nextText);
      const nextValid = nextText === "" ? optional : Number.isFinite(next) && next >= min && next <= max && Math.abs(next / step - Math.round(next / step)) < 1e-7;
      const nextValue = nextText === "" ? undefined : next;
      setDraft({ value: nextValid ? nextValue : value, text: nextText });
      if (nextValid) onChange(nextValue);
    }} />
  </div>;
}

function Choice({ label, value, options, onChange }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (value: string) => void }) {
  const id = useId();
  return <div className="min-w-0 space-y-2"><Label htmlFor={id} className="break-words leading-snug">{label}</Label><Select value={value} onValueChange={onChange}><SelectTrigger id={id} aria-label={label} className="w-full min-w-0 [&>span]:truncate"><SelectValue /></SelectTrigger><SelectContent>{options.map(option => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent></Select></div>;
}

function skillOptions(catalog: LimbusCatalog): SkillOption[] {
  const options: SkillOption[] = [];
  const add = (entry: LimbusCatalog["identities"][number] | LimbusCatalog["egos"][number], skills: LimbusSkill[], stage: number, kind: string, variant = "") => {
    for (const skill of skills) {
      if (skill.coins < 1 || skill.coins > LIMBUS_CLASH_LIMITS.coins || skill.noClash || (skill.defenseType && skill.defenseType !== "attack") || (!skill.attackType && skill.defenseType !== "attack")) continue;
      if (skill.coinTypes?.some(type => type !== "normal" && type !== "unbreakable")) continue;
      options.push({ value: `${kind}:${entry.id}:${stage}:${variant}:${skill.id}`, label: `${sinnerName(entry.sinnerId)} · ${entry.name} · ${skill.name}`, description: `${kind === "identity" ? "동기화" : "해석"} ${stage}단계${variant ? ` · ${variant}` : ""} · ${skill.basePower} ${skill.coinPower >= 0 ? "+" : ""}${skill.coinPower} ×${skill.coins}`, keywords: [entry.nameEn, String(skill.tier ?? "")], skill, stage });
    }
  };
  for (const entry of catalog.identities) {
    if (entry.stages?.length) for (const stage of entry.stages) add(entry, stage.skills, stage.stage, "identity");
    else add(entry, entry.skills, entry.skills[0]?.uptie ?? 4, "identity");
  }
  for (const entry of catalog.egos) {
    if (entry.stages?.length) for (const stage of entry.stages) {
      add(entry, stage.awakeningSkills, stage.stage, "ego", "각성");
      add(entry, stage.corrosionSkills, stage.stage, "ego", "침식");
    } else {
      add(entry, [entry.awakening], entry.awakening.uptie ?? 4, "ego", "각성");
      if (entry.corrosion) add(entry, [entry.corrosion], entry.corrosion.uptie ?? 4, "ego", "침식");
    }
  }
  return options;
}

function initialSide(): EditableSide {
  return { commonPower: 3, side: { basePower: 4, coins: Array.from({ length: 3 }, () => ({ power: 3, kind: "normal", attackReuses: 0 })), sanity: 0, paralysis: 0, offenseLevel: 65, baseModifier: 0, coinModifier: 0, finalModifier: 0, clashModifier: 0 } };
}

function SideEditor({ label, value, onChange, options, levelCap }: { label: string; value: EditableSide; onChange: (value: EditableSide) => void; options: SkillOption[]; levelCap: number }) {
  const { side } = value;
  const [selected, setSelected] = useState("");
  const [importError, setImportError] = useState("");
  const useHeadsId = useId(), openingHeadsId = useId();
  const chosen = options.find(option => option.value === selected);
  const attack = clashAttackRemainder(side);
  function update(patch: Partial<PreciseClashSide>) { onChange({ ...value, side: { ...side, ...patch } }); }
  function updateCoin(index: number, patch: Partial<LimbusClashCoin>) { update({ coins: side.coins.map((coin, i) => i === index ? { ...coin, ...patch } : coin) }); }
  function loadSkill() {
    if (!chosen) return;
    try {
      const imported = clashSideFromSkill(chosen.skill, levelCap);
      onChange({ commonPower: chosen.skill.coinPower, source: chosen, side: { ...imported, sanity: side.sanity, headsChance: side.headsChance, openingHeadsChance: side.openingHeadsChance, paralysis: side.paralysis } });
      setImportError("");
    } catch (error) { setImportError(error instanceof Error ? error.message : "이 스킬을 가져올 수 없습니다."); }
  }
  return <section className="min-w-0 space-y-4 rounded-lg border p-3" aria-label={`${label} 합 조건`}>
    <h4 className="font-semibold">{label}</h4>
    <div className="min-w-0 space-y-2">
      <Label className="leading-snug">도감 공격 스킬 · 단계 포함</Label>
      <SearchableSelect options={options} value={selected} onValueChange={setSelected} ariaLabel={`${label} 가져올 스킬`} placeholder="인격 또는 E.G.O 스킬 선택" searchPlaceholder="수감자 · 인격 · 스킬 · 단계 검색" />
      <Button type="button" variant="outline" size="content" className="w-full" disabled={!chosen} onClick={loadSkill}>{label} 스킬 불러오기</Button>
      {value.source && <p className="break-words text-xs leading-relaxed text-muted-foreground">불러온 기본값: {value.source.label} · {value.source.stage}단계 · Lv.{levelCap}. 이후 수정은 직접 입력값입니다. 조건부 효과와 E.G.O 정신력 비용은 자동 적용하지 않습니다.</p>}
      {importError && <p role="alert" className="text-sm text-destructive">{importError}</p>}
    </div>
    <div className={fieldGrid}>
      <NumberField label={`${label} 기본 위력`} min={-1_000} max={1_000} value={side.basePower} onChange={basePower => update({ basePower: basePower! })} />
      <NumberField label={`${label} 코인 위력`} min={-100} max={100} value={value.commonPower} onChange={power => onChange({ ...value, commonPower: power!, side: { ...side, coins: side.coins.map(coin => ({ ...coin, power: power! })) } })} />
      <NumberField label={`${label} 코인 수`} min={1} max={LIMBUS_CLASH_LIMITS.coins} value={side.coins.length} onChange={count => update({ coins: Array.from({ length: count! }, (_, index) => side.coins[index] ?? { power: value.commonPower, kind: "normal", attackReuses: 0 }) })} />
      <NumberField label={`${label} 정신력`} min={-45} max={45} value={side.sanity} onChange={sanity => update({ sanity: sanity! })} />
      <NumberField label={`${label} 공격 레벨`} max={999} optional value={side.offenseLevel} onChange={offenseLevel => update({ offenseLevel })} />
      <NumberField label={`${label} 마비 횟수`} max={999} value={side.paralysis ?? 0} onChange={paralysis => update({ paralysis: paralysis! })} />
    </div>
    <p className="text-xs leading-relaxed text-muted-foreground">앞면 {percentage(side.headsChance ?? (50 + side.sanity) / 100)} · 코인 위력 일괄 입력 시 코인별 위력도 함께 바뀝니다.</p>
    <Collapsible className="min-w-0 space-y-3">
      <CollapsibleTrigger asChild><Button type="button" variant="outline" size="content" className="w-full">{label} 보정 · 코인별 설정</Button></CollapsibleTrigger>
      <CollapsibleContent className="min-w-0 space-y-4">
        <div className={fieldGrid}>{([
          ["baseModifier", "기본 위력 보정"], ["coinModifier", "코인 위력 보정"], ["finalModifier", "최종 위력 보정"], ["clashModifier", "합 위력 보정"],
        ] as const).map(([key, name]) => <NumberField key={key} label={`${label} ${name}`} value={side[key] ?? 0} min={-100} max={100} onChange={number => update({ [key]: number! })} />)}</div>
        <div className="min-w-0 space-y-3 rounded-lg bg-muted/40 p-3">
          <div className="flex min-w-0 items-center gap-3"><Switch id={useHeadsId} checked={side.headsChance !== undefined} onCheckedChange={checked => update({ headsChance: checked ? (50 + side.sanity) / 100 : undefined })} /><Label htmlFor={useHeadsId} className="min-w-0 leading-snug">{label} 앞면 확률 직접 지정</Label></div>
          {side.headsChance !== undefined && <NumberField label={`${label} 앞면 확률 (%)`} value={side.headsChance * 100} step={0.01} onChange={number => update({ headsChance: number! / 100 })} />}
          <div className="flex min-w-0 items-center gap-3"><Switch id={openingHeadsId} checked={side.openingHeadsChance !== undefined} onCheckedChange={checked => update({ openingHeadsChance: checked ? side.headsChance ?? (50 + side.sanity) / 100 : undefined })} /><Label htmlFor={openingHeadsId} className="min-w-0 leading-snug">{label} 첫 합만 앞면 확률 변경</Label></div>
          {side.openingHeadsChance !== undefined && <NumberField label={`${label} 첫 합 앞면 확률 (%)`} value={side.openingHeadsChance * 100} step={0.01} onChange={number => update({ openingHeadsChance: number! / 100 })} />}
          <p className="text-xs leading-relaxed text-muted-foreground">직접 지정은 정신력보다 우선합니다. 0%·100% 고정 효과도 입력할 수 있습니다. 마비는 앞뒷면과 관계없이 위력을 0으로 만듭니다.</p>
        </div>
        <fieldset className="min-w-0 space-y-3">
          <legend className="mb-2 text-sm font-medium">{label} 코인별 위력 · 파괴 불가 · 재사용</legend>
          {side.coins.map((coin, index) => <div key={index} className="min-w-0 space-y-2 rounded-lg border p-3">
            <p className="text-sm font-medium">코인 {index + 1}</p>
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <NumberField label={`${label} 코인 ${index + 1} 합 위력`} min={-100} max={100} value={coin.power} onChange={power => updateCoin(index, { power: power! })} />
              <NumberField label={`${label} 코인 ${index + 1} 공격 재사용 횟수`} max={10} value={coin.attackReuses ?? 0} onChange={attackReuses => updateCoin(index, { attackReuses: attackReuses! })} />
            </div>
            <Choice label={`${label} 코인 ${index + 1} 종류`} value={coin.kind ?? "normal"} options={[{ value: "normal", label: "일반 코인" }, { value: "unbreakable", label: "파괴 불가 (붉은) 코인" }]} onChange={kind => updateCoin(index, { kind: kind as LimbusClashCoin["kind"] })} />
          </div>)}
          <p className="text-xs leading-relaxed text-muted-foreground">코인 순서는 게임의 1번부터입니다. 위력에는 합 중 적용되는 확정값을 입력하세요. [적중 시] 위력 변화와 재사용은 공격 단계 효과라 합 코인을 늘리지 않습니다. [사용 시] 코인 추가는 코인 수에 직접 반영하세요.</p>
          <p className="text-xs leading-relaxed text-muted-foreground">공격 재사용 설정 합계 {attack.attackReuses}회 · 합 패배 후 남을 수 있는 붉은 코인 {attack.unbreakable}개. 실제 공격은 생존·흐트러짐·코인 삭제 등 후속 조건에 따라 달라집니다.</p>
        </fieldset>
      </CollapsibleContent>
    </Collapsible>
    {value.source?.skill.description && <Collapsible className="min-w-0 space-y-2"><CollapsibleTrigger asChild><Button type="button" variant="ghost" size="content" className="w-full">{label} 불러온 스킬 효과 확인</Button></CollapsibleTrigger><CollapsibleContent><p className="whitespace-pre-wrap break-words rounded-lg bg-muted/40 p-3 text-xs leading-relaxed">{value.source.skill.description}</p></CollapsibleContent></Collapsible>}
  </section>;
}

export function LimbusClashCalculator({ catalog }: Props) {
  const [left, setLeft] = useState(initialSide);
  const [right, setRight] = useState(initialSide);
  const [rules, setRules] = useState<LimbusClashRules>(DEFAULT_LIMBUS_CLASH_RULES);
  const options = useMemo(() => skillOptions(catalog), [catalog]);
  const comparedRules: LimbusClashRules = { lossOrder: rules.lossOrder === "first" ? "last" : "first", crackedCoins: rules.crackedCoins === "attack-only" ? "reroll-at-one" : "attack-only" };
  const result = useMemo(() => calculatePreciseClash(left.side, right.side, { rules }), [left.side, right.side, rules]);
  const comparison = useMemo(() => calculatePreciseClash(left.side, right.side, { rules: { lossOrder: rules.lossOrder === "first" ? "last" : "first", crackedCoins: rules.crackedCoins === "attack-only" ? "reroll-at-one" : "attack-only" } }), [left.side, right.side, rules]);
  const difference = (comparison.win - result.win) * 100;
  const differenceRange = [(comparison.win - result.win - result.unresolved) * 100, (comparison.win + comparison.unresolved - result.win) * 100];
  return <section className={panel} aria-label="합 확률 계산">
    <div><h3 className="font-semibold">합 확률 · 마비와 코인별 조건</h3><p className="mt-1 text-sm leading-relaxed text-muted-foreground">남은 코인을 다시 굴리는 전체 합을 계산합니다. 무승부도 한 라운드이며 마비를 소비합니다. 입력값과 아래 규칙 가정을 기준으로 확률을 합산합니다.</p></div>
    <div className="min-w-0 space-y-3 rounded-lg border bg-muted/30 p-3">
      <h4 className="text-sm font-medium">계산 규칙 가정</h4>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <Choice label="합 패배 시 코인 소실 순서" value={rules.lossOrder} options={[{ value: "first", label: "첫 코인부터" }, { value: "last", label: "마지막 코인부터" }]} onChange={lossOrder => setRules({ ...rules, lossOrder: lossOrder as LimbusClashRules["lossOrder"] })} />
        <Choice label="균열 코인의 다음 합 처리" value={rules.crackedCoins} options={[{ value: "attack-only", label: "합에서 제외 · 공격에 보존" }, { value: "reroll-at-one", label: "합에서 ±1로 다시 굴림" }]} onChange={crackedCoins => setRules({ ...rules, crackedCoins: crackedCoins as LimbusClashRules["crackedCoins"] })} />
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">공개 전투 구현과 계산기에서 위 두 규칙이 서로 달랐고, 최신 공식 설명만으로 세부 처리를 확정하지 못했습니다. 기본 가정은 첫 코인부터 소실·균열 후 합 제외입니다. 이질·붉은 코인은 비교 결과도 확인하세요. 균열 ±1 모델은 원래 코인의 부호를 유지하며 코인 보정은 이후 적용합니다.</p>
    </div>
    <div className="grid min-w-0 gap-4 xl:grid-cols-2">
      <SideEditor label="아군" value={left} onChange={setLeft} options={options} levelCap={catalog.growth.levelCap} />
      <SideEditor label="상대" value={right} onChange={setRight} options={options} levelCap={catalog.growth.levelCap} />
    </div>
    <div aria-live="polite" aria-atomic="true" className="min-w-0 space-y-3">
      <dl className="grid min-w-0 gap-2 sm:grid-cols-3">{[["아군 승리", result.win], ["상대 승리", result.lose], ["99회 무효", result.void]].map(([name, chance]) => <div key={name} className="flex min-w-0 items-center justify-between gap-3 rounded-lg bg-muted/50 p-3 sm:block"><dt className="text-xs text-muted-foreground">{name}</dt><dd className="break-words text-lg font-semibold tabular-nums sm:mt-1">{percentage(Number(chance))}</dd></div>)}</dl>
      {result.unresolved > 0 && <p role="alert" className="rounded-lg border border-amber-500/40 p-3 text-sm">계산 한계로 미결 {percentage(result.unresolved)}. 승리 확률은 확정된 확률의 하한이며, 미결 확률을 승리·패배·99회 무효에 배분하지 않았습니다.</p>}
      <p className="text-xs leading-relaxed text-muted-foreground">첫 합: 아군 승리 {percentage(result.opening.win)} · 무승부 {percentage(result.opening.tie)} · 상대 승리 {percentage(result.opening.lose)}<br />첫 합 위력: 아군 {result.opening.leftRange.join("~")} · 상대 {result.opening.rightRange.join("~")} / 공격 레벨 보정: 아군 +{result.offenseBonus.left} · 상대 +{result.offenseBonus.right}</p>
      <p className="rounded-lg border p-3 text-xs leading-relaxed" data-testid="limbus-clash-model-comparison">비교 가정: {comparedRules.lossOrder === "first" ? "첫" : "마지막"} 코인부터 소실 · 균열 {comparedRules.crackedCoins === "attack-only" ? "합 제외" : "±1 재굴림"}. 아군 승리 {percentage(comparison.win)}{comparison.unresolved > 0 ? `~${percentage(comparison.win + comparison.unresolved)}` : ""} · 현재 가정과 {result.unresolved > 0 || comparison.unresolved > 0 ? `${differenceRange[0].toFixed(2)}~${differenceRange[1].toFixed(2)}` : `${difference >= 0 ? "+" : ""}${difference.toFixed(2)}`} %p 차이{comparison.unresolved > 0 ? ` · 미결 ${percentage(comparison.unresolved)}` : ""}. 서로 다른 가정의 결과이며 실제 게임 검증을 대신하지 않습니다.</p>
    </div>
    <Collapsible className="min-w-0 space-y-2"><CollapsibleTrigger asChild><Button type="button" variant="ghost" size="content" className="w-full">적용 규칙과 계산 범위</Button></CollapsibleTrigger><CollapsibleContent className="min-w-0 space-y-2 text-xs leading-relaxed text-muted-foreground">
      <p>정신력 -45~45는 앞면 5~95%입니다. 마비 1회는 굴리는 코인 1개의 위력을 0으로 고정하며, 무승부·승패 모두 굴린 수만큼 차감합니다. 공격 레벨은 양쪽이 입력되었을 때 높은 쪽만 차이 ÷ 3을 내림해 더합니다.</p>
      <p>기본 보정 → 코인 위력 합산과 0 하한 → 최종 보정과 0 하한 → 합 보정·공격 레벨 보정과 0 하한 순서입니다. 코인 위력 보정은 각 앞면에 더합니다. 음수 코인 강화는 부호에 맞춰 직접 음수 보정을 입력하세요.</p>
      <p>정신력은 합 도중 일정하다고 가정합니다. 피해·흐트러짐·출혈 사망·특수 코인 삭제·라운드마다 바뀌는 조건부 효과는 이 확률에 포함하지 않습니다. 절제·소거 등 다른 특수 코인을 일반 또는 붉은 코인으로 자동 변환하지 않습니다. 도감의 일반·붉은 공격 스킬만 가져옵니다.</p>
      <p>최대 12코인·마비 999회·99라운드를 계산합니다. 상태·연산 상한에 도달하면 남은 확률을 미결로 표시합니다. 확률을 임의로 잘라 승률에 나누지 않습니다. 합 승리는 피해를 받지 않는다는 뜻이 아닙니다.</p>
      <p><a className="underline" href="https://github.com/MusicOnline/LimbusCompute/blob/2dc7706a6e950ca8e3241b8e24ce392835b50fdb/utils/computeClash.ts" target="_blank" rel="noreferrer">마비·합 확률 구현</a> · <a className="underline" href="https://github.com/eldritchtools/limbus-assets/blob/8a6b896873d281adfb21bc79907625dc7079ec3b/data/statuses.json" target="_blank" rel="noreferrer">상태 효과 원문</a> · <a className="underline" href="https://github.com/chickeninthecorner/limbus-clash-calculator/blob/282dfb2da79e262206bbe64530505299b774e1e0/clash.cpp" target="_blank" rel="noreferrer">균열 재굴림 비교 구현</a></p>
    </CollapsibleContent></Collapsible>
  </section>;
}
