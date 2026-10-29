"use client";

import { ChevronDown, Recycle } from "lucide-react";
import { useId, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { WuwaCatalog } from "@/modules/wuthering-waves/catalog-types";
import { calculateEchoGrowth, ECHO_LEVELING, ECHO_LEVELING_STAGES, ECHO_MAX_COUNT, ECHO_MAX_OWNED, echoCumulativeExp, echoProgressLimit, echoTuningSlots, estimateEchoRecycle } from "@/modules/wuthering-waves/echo-leveling";
import { WuwaIcon, WuwaPanel } from "./primitives";

const format = (value: number) => value.toLocaleString("ko-KR", { maximumFractionDigits: 2 });
const parse = (value: string) => /^\d+$/.test(value.trim()) ? Number(value) : Number.NaN;

type GrowthFields = { currentLevel: string; targetLevel: string; currentExp: string; currentTuning: string; targetTuning: string; count: string };
type RecycleFields = { level: string; progressExp: string; tuning: string; count: string };

function GrowthField({ label, value, onChange, max, min = 0, hint }: { label: string; value: string; onChange: (value: string) => void; max: number; min?: number; hint?: string }) {
  const id = useId();
  const numeric = parse(value);
  const invalid = !Number.isSafeInteger(numeric) || numeric < min || numeric > max;
  return <div className="min-w-0 space-y-1.5"><Label htmlFor={id} className="text-xs text-muted-foreground">{label}</Label><Input id={id} type="text" inputMode="numeric" maxLength={12} aria-invalid={invalid} value={value} onChange={(event) => onChange(event.target.value)} aria-describedby={hint ? `${id}-hint` : undefined} />{hint && <p id={`${id}-hint`} className="text-[11px] leading-relaxed text-muted-foreground">{hint}</p>}</div>;
}

function Errors({ errors }: { errors: string[] }) {
  return <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"><p className="font-medium">입력값을 확인하세요.</p><ul className="mt-1 list-inside list-disc space-y-1">{errors.map((error) => <li key={error}>{error}</li>)}</ul></div>;
}

export function EchoLevelingPanel({ catalog }: { catalog: WuwaCatalog }) {
  const [fields, setFields] = useState<GrowthFields>({ currentLevel: "0", targetLevel: "25", currentExp: "0", currentTuning: "0", targetTuning: "5", count: "1" });
  const [owned, setOwned] = useState<Record<string, string>>({});
  const [recycle, setRecycle] = useState<RecycleFields>({ level: "20", progressExp: "0", tuning: "4", count: "1" });
  const input = {
    currentLevel: parse(fields.currentLevel), targetLevel: parse(fields.targetLevel), currentExp: parse(fields.currentExp),
    currentTuning: parse(fields.currentTuning), targetTuning: parse(fields.targetTuning), count: parse(fields.count),
    owned: Object.fromEntries(Object.entries(owned).map(([key, value]) => [key, parse(value)])),
  };
  const result = calculateEchoGrowth(input);
  const recycleResult = estimateEchoRecycle({ level: parse(recycle.level), progressExp: parse(recycle.progressExp), tuning: parse(recycle.tuning), count: parse(recycle.count) });
  const update = (key: keyof GrowthFields) => (value: string) => setFields((previous) => ({ ...previous, [key]: value }));
  const updateRecycle = (key: keyof RecycleFields) => (value: string) => setRecycle((previous) => ({ ...previous, [key]: value }));
  const materials = ECHO_LEVELING.materials.map((item) => ({ ...item, name: catalog.items.find((entry) => entry.id === item.id)?.name ?? item.name }));
  const currentSlots = echoTuningSlots(input.currentLevel);
  const targetSlots = echoTuningSlots(input.targetLevel);

  return <div className="space-y-5">
    <WuwaPanel title="에코 육성 재료 계산" description="5성 에코 전용 · 같은 현재 상태의 에코를 여러 개 키울 때의 추가 비용입니다. 레벨 상승과 부옵션 튜닝을 따로 계산합니다." action={<Badge variant="outline">+0 → +25 · 142,600 EXP</Badge>}>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <GrowthField label="현재 에코 레벨" value={fields.currentLevel} max={25} onChange={update("currentLevel")} />
        <GrowthField label="목표 에코 레벨" value={fields.targetLevel} max={25} onChange={update("targetLevel")} />
        <GrowthField label="육성할 에코 수" value={fields.count} min={1} max={ECHO_MAX_COUNT} onChange={update("count")} hint="모든 에코가 같은 레벨·EXP·튜닝 상태라고 가정합니다." />
        <GrowthField label="현재 레벨 내 EXP" value={fields.currentExp} max={echoProgressLimit(input.currentLevel)} onChange={update("currentExp")} hint="현재 레벨의 진행 막대에 쌓인 EXP입니다. 0이면 레벨 시작점입니다." />
        <GrowthField label="현재 완료한 튜닝 수" value={fields.currentTuning} max={currentSlots} onChange={update("currentTuning")} hint={`현재 레벨에서 최대 ${currentSlots}개 · 이미 지불한 튜닝은 제외합니다.`} />
        <GrowthField label="목표 총 튜닝 수" value={fields.targetTuning} max={targetSlots} onChange={update("targetTuning")} hint={`목표 레벨에서 최대 ${targetSlots}개 · 튜닝하지 않을 슬롯은 제외하세요.`} />
      </div>
      <div className="mt-5 space-y-3"><h3 className="text-sm font-medium">보유 재료</h3><p className="text-xs leading-relaxed text-muted-foreground">이 계산기에 입력한 보유량만 사용합니다. 게임 계정이나 다른 계산기의 재고를 자동으로 차감하지 않습니다.</p>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{materials.map((item) => <div key={item.id} className="flex min-w-0 items-start gap-2 rounded-xl border border-border/60 bg-muted/15 p-3"><WuwaIcon entity={item} size={40} className="size-10" /><div className="min-w-0 flex-1"><GrowthField label={`${item.name} 보유량`} value={owned[item.id] ?? "0"} max={ECHO_MAX_OWNED} onChange={(value) => setOwned((previous) => ({ ...previous, [item.id]: value }))} hint={item.exp > 0 ? `1개 = ${format(item.exp)} EXP` : undefined} /></div></div>)}</div>
      </div>
      <div className="mt-5" aria-live="polite">{result.ok ? <div className="space-y-3"><div className="grid gap-3 sm:grid-cols-3">{[
        { label: "에코 EXP", required: result.value.required.exp, deficit: result.value.deficit.exp, note: `보유 통 환산 ${format(result.value.ownedExp)} EXP` },
        { label: "특급 튜너", required: result.value.required.tuners, deficit: result.value.deficit.tuners, note: "새 튜닝 1회당 10개" },
        { label: "클램 코인", required: result.value.required.credits, deficit: result.value.deficit.credits, note: `레벨 ${format(result.value.required.levelingCredits)} + 튜닝 ${format(result.value.required.tuningCredits)}` },
      ].map((resource) => <div key={resource.label} className="min-w-0 rounded-xl border border-border/70 bg-muted/20 p-3"><h3 className="text-xs text-muted-foreground">{resource.label} 필요량</h3><p className="mt-1 break-words text-lg font-semibold tabular-nums">{format(resource.required)}</p><p className="text-xs font-medium">부족 {format(resource.deficit)}</p><p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">{resource.note}</p></div>)}</div>
        <div className="rounded-xl border border-border/60 p-3"><h3 className="text-xs font-medium">비밀음파 통 단일 등급 환산</h3><div className="mt-2 grid gap-2 sm:grid-cols-2">{result.value.equivalents.map((item) => <p key={item.id} className="text-xs leading-relaxed"><span className="text-muted-foreground">{item.name}</span> · 총 {format(item.required)}개 / 부족분 {format(item.deficit)}개</p>)}</div><p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">각 줄은 그 등급만 쓸 때의 EXP 합계 환산입니다. 줄을 더하지 마세요. 여러 등급의 최적 투입 조합은 계산하지 않습니다. 개별 에코의 재료 투입 단위·초과 EXP·게임 반올림에 따라 실제 투입량과 코인이 달라질 수 있습니다.</p></div>
      </div> : <Errors errors={result.errors} />}</div>
      <Collapsible className="mt-4 rounded-xl border border-border/60"><CollapsibleTrigger asChild><Button variant="ghost" size="content" className="w-full justify-between text-left"><span className="flex items-center gap-2"><Recycle className="size-4" />별도 회수 예상 계산</span><ChevronDown className="size-4" /></Button></CollapsibleTrigger><CollapsibleContent className="space-y-3 border-t border-border/60 p-3">
        <p className="text-xs leading-relaxed text-muted-foreground">버릴 에코의 레벨·현재 EXP·실제로 완료한 튜닝을 입력하세요. 위 육성 계획과 독립된 가정이며, 회수량을 보유 재료에 더하거나 실제 에코를 삭제하지 않습니다.</p>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><GrowthField label="회수 에코 레벨" value={recycle.level} max={25} onChange={updateRecycle("level")} /><GrowthField label="회수 레벨 내 EXP" value={recycle.progressExp} max={echoProgressLimit(parse(recycle.level))} onChange={updateRecycle("progressExp")} /><GrowthField label="회수 완료 튜닝 수" value={recycle.tuning} max={echoTuningSlots(parse(recycle.level))} onChange={updateRecycle("tuning")} /><GrowthField label="회수할 에코 수" value={recycle.count} min={1} max={ECHO_MAX_COUNT} onChange={updateRecycle("count")} /></div>
        <div aria-live="polite">{recycleResult.ok ? <div className="rounded-lg bg-muted/30 p-3 text-sm leading-relaxed"><p>투입 EXP {format(recycleResult.value.investedExp)} → 75% 이론값 {format(recycleResult.value.theoreticalExp)}</p><p className="font-medium">통으로 회수 예상 {format(recycleResult.value.tubeExpEstimate)} EXP · 특급 튜너 {format(recycleResult.value.tuners)}개</p><p className="mt-2 text-xs text-muted-foreground">에코마다 500 EXP 단위로 내림한 보수적 추정입니다. 이론값과의 차이 {format(recycleResult.value.roundingLoss)} EXP. 튜너는 실제 사용량의 30%를 기준으로 합니다. 코인 환급은 근거가 충분하지 않아 미반영합니다. 잔여 EXP와 실제 분해 미리보기를 확인하세요.</p></div> : <Errors errors={recycleResult.errors} />}</div>
      </CollapsibleContent></Collapsible>
    </WuwaPanel>
    <WuwaPanel title="+5씩 확인하는 에코 육성 가이드" description="세트와 주 옵션을 먼저 맞추고, 공개된 부옵션으로 다음 투자를 판단하세요. 아래 기준은 재료 관리용 제안이며 성공 확률이나 최적 피해량을 보장하지 않습니다.">
      <ol className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">{ECHO_LEVELING_STAGES.map((stage, index) => <li key={stage.level} className="flex min-w-0 flex-col rounded-xl border border-border/70 bg-muted/15 p-3"><Badge variant="secondary" className="mb-2 w-fit">+{stage.level} · {index + 1}옵션</Badge><h3 className="text-sm font-medium">{stage.title}</h3><p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">누적 {format(echoCumulativeExp(stage.level))} EXP<br />이번 구간 +{format(echoCumulativeExp(stage.level) - echoCumulativeExp(stage.level - 5))} EXP</p><p className="my-3 flex-1 text-xs leading-relaxed">{stage.decision}</p><Button type="button" variant="outline" size="content" className="w-full text-xs" disabled={!Number.isInteger(input.currentLevel) || input.currentLevel < 0 || input.currentLevel > stage.level} onClick={() => setFields((previous) => ({ ...previous, targetLevel: String(stage.level), targetTuning: String(stage.level / 5) }))}>목표 +{stage.level}로 계산</Button></li>)}</ol>
      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">부옵션은 5레벨마다 튜닝으로 공개되며, 이미 나온 옵션의 수치가 이후 레벨에서 성장하지 않습니다. 필요한 공명 효율·주력 피해 유형·능력치 계수를 캐릭터별로 확인하세요. 희귀한 세트/주 옵션이나 첫 세팅은 보관 기준을 완화할 수 있고, 더 좋은 대체품이 있을 때는 엄격하게 선별할 수 있습니다.</p>
      <p className="mt-4 text-[11px] leading-relaxed text-muted-foreground">5성 전용 · 데이터 {ECHO_LEVELING.version} / 리소스 {ECHO_LEVELING.resourceVersion} · 확인 {ECHO_LEVELING.verifiedAt}<br /><a href={ECHO_LEVELING.dataSource} target="_blank" rel="noreferrer" className="underline underline-offset-2">게임 데이터 미러 (고정 리비전)</a> · <a href={ECHO_LEVELING.guideSource} target="_blank" rel="noreferrer" className="underline underline-offset-2">Optimized Gaming / WuWaBuild 육성 가이드 ({ECHO_LEVELING.guidePublishedAt})</a> · <a href={ECHO_LEVELING.statsSource} target="_blank" rel="noreferrer" className="underline underline-offset-2">Prydwen 옵션 규칙</a><br />커뮤니티 자료와 게임 데이터 미러 기반입니다. 게임 업데이트 뒤에는 게임 내 표시 비용과 회수 미리보기를 우선하세요. 게임 이미지 © KURO GAMES.</p>
    </WuwaPanel>
  </div>;
}
