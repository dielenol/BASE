"use client";

import { useId, useMemo, useState } from "react";

import { CatalogImage } from "@/components/limbus/catalog-image";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { addSelectedDeckGoals, calculateClashProbability, calculateExtractionChance, calculateGoalCost, calculateGrowthPlan, estimateLuxRuns, type LimbusClashSide } from "@/modules/limbus/calculations";
import { LIMBUS_SINNERS, sinnerName, type LimbusCatalog } from "@/modules/limbus/types";
import type { LimbusWorkspace } from "@/modules/limbus/workspace";

type Props = { catalog: LimbusCatalog; state: LimbusWorkspace; onChange: (next: LimbusWorkspace) => void; disabled: boolean };
const format = (value: number) => value.toLocaleString("ko-KR", { maximumFractionDigits: 2 });
const percentage = (value: number) => `${(value * 100).toFixed(2)}%`;
const panel = "min-w-0 space-y-4 rounded-xl border bg-card p-4";

function NumberField({ label, value, onChange, min = 0, max = 1_000_000_000, disabled = false }: { label: string; value: number; onChange: (value: number) => void; min?: number; max?: number; disabled?: boolean }) {
  const id = useId();
  const [draft, setDraft] = useState({ value, text: String(value) });
  const text = draft.value === value ? draft.text : String(value);
  const parsed = Number(text);
  const valid = text !== "" && Number.isSafeInteger(parsed) && parsed >= min && parsed <= max;
  return <div className="min-w-0 space-y-2"><Label htmlFor={id} className="leading-snug">{label}</Label><Input id={id} type="number" inputMode={min < 0 ? "text" : "numeric"} min={min} max={max} value={text} disabled={disabled} aria-invalid={!valid} onBlur={() => { if (!valid) setDraft({ value, text: String(value) }); }} onChange={(event) => {
    const next = Number(event.target.value);
    const nextValid = event.target.value !== "" && Number.isSafeInteger(next) && next >= min && next <= max;
    setDraft({ value: nextValid ? next : value, text: event.target.value });
    if (nextValid) onChange(next);
  }} /></div>;
}

export function LimbusGrowth({ catalog, state, onChange, disabled }: Props) {
  return <Tabs defaultValue="growth" className="min-w-0 space-y-4">
    <TabsList className="grid w-full grid-cols-3"><TabsTrigger value="growth">육성 계획</TabsTrigger><TabsTrigger value="clash">합 계산</TabsTrigger><TabsTrigger value="extraction">추출 계획</TabsTrigger></TabsList>
    <TabsContent value="growth"><GrowthPlan catalog={catalog} state={state} onChange={onChange} disabled={disabled} /></TabsContent>
    <TabsContent value="clash"><ClashCalculator /></TabsContent>
    <TabsContent value="extraction"><ExtractionCalculator lunacy={state.resources.lunacy} /></TabsContent>
  </Tabs>;
}

function GrowthPlan({ catalog, state, onChange, disabled }: Props) {
  const [target, setTarget] = useState("");
  const [includeDispense, setIncludeDispense] = useState(false);
  const [crateAllocation, setCrateAllocation] = useState<Record<string, number>>({});
  const [skipXp, setSkipXp] = useState(false);
  const [skipThread, setSkipThread] = useState(false);
  const [threadBonus, setThreadBonus] = useState(true);
  const [xpLevel, setXpLevel] = useState(String(catalog.growth.xpLux.at(-1)?.level ?? ""));
  const [threadLevel, setThreadLevel] = useState(String(catalog.growth.threadLux.at(-1)?.level ?? ""));
  const options = useMemo(() => [
    ...catalog.identities.map((entry) => ({ value: `identity:${entry.id}`, label: `${sinnerName(entry.sinnerId)} · ${entry.name}`, description: `${"0".repeat(entry.rarity)} 인격`, keywords: [entry.nameEn], icon: <CatalogImage src={entry.image} alt="" className="size-8 shrink-0 aspect-square" sizes="32px" /> })),
    ...catalog.egos.map((entry) => ({ value: `ego:${entry.id}`, label: `${sinnerName(entry.sinnerId)} · ${entry.name}`, description: `${entry.rank} E.G.O`, keywords: [entry.nameEn], icon: <CatalogImage src={entry.image} alt="" className="size-8 shrink-0 aspect-square" sizes="32px" /> })),
  ], [catalog.identities, catalog.egos]);
  const targetSinners = new Set(state.goals.flatMap((goal) => {
    const entry = goal.kind === "identity" ? catalog.identities.find((identity) => identity.id === goal.targetId) : catalog.egos.find((ego) => ego.id === goal.targetId);
    return entry ? [String(entry.sinnerId)] : [];
  }));
  const activeAllocation = Object.fromEntries(Object.entries(crateAllocation).filter(([id]) => targetSinners.has(id)));
  const plan = calculateGrowthPlan(catalog, state, { includeDispense, crateAllocation: activeAllocation });
  const xpLux = catalog.growth.xpLux.find((row) => String(row.level) === xpLevel);
  const threadLux = catalog.growth.threadLux.find((row) => String(row.level) === threadLevel);
  const xpRuns = xpLux ? estimateLuxRuns(plan.missing.xp, skipXp ? xpLux.skipExperience : xpLux.experience, xpLux.modules * (skipXp ? 2 : 1)) : null;
  const threadReward = threadLux ? skipThread ? threadBonus ? threadLux.skipThread : threadLux.thread * 1.5 : threadBonus ? threadLux.bonusThread : threadLux.thread : 0;
  const threadRuns = threadLux ? estimateLuxRuns(plan.missing.thread, threadReward, threadLux.modules * (skipThread ? 2 : 1)) : null;
  const farmingModules = (xpRuns?.modules ?? 0) + (threadRuns?.modules ?? 0);
  const missingModules = Math.max(0, farmingModules - state.resources.modules);
  const selectedDeck = state.decks.find((deck) => deck.id === state.selectedDeckId);

  function addGoal() {
    const separator = target.indexOf(":");
    const kind = target.slice(0, separator);
    const targetId = target.slice(separator + 1);
    if (disabled || (kind !== "identity" && kind !== "ego") || !targetId || state.goals.length >= 100) return;
    if (state.goals.some((goal) => goal.kind === kind && goal.targetId === targetId)) return;
    const entry = kind === "identity" ? catalog.identities.find((identity) => identity.id === targetId) : catalog.egos.find((ego) => ego.id === targetId);
    if (!entry) return;
    const currentStage = kind === "identity" ? state.ownedIdentities[targetId]?.uptie ?? 1 : state.ownedEgos[targetId]?.threadspin ?? 1;
    onChange({ ...state, goals: [...state.goals, { id: crypto.randomUUID(), kind, targetId, level: kind === "identity" ? catalog.growth.levelCap : 1, uptie: Math.max(4, currentStage) }] });
  }

  return <div className="min-w-0 space-y-4">
    <section className={panel} aria-label="육성 목표">
      <div><h3 className="font-semibold">목표를 모아 부족한 재화를 확인하세요</h3><p className="mt-1 text-sm text-muted-foreground">보유 기록을 기준으로 계산합니다. 미보유 대상은 Lv.1 · 1단계부터의 가정이며 게임 계정과 연동되지 않습니다.</p></div>
      <div className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_auto]"><SearchableSelect options={options} value={target} onValueChange={setTarget} ariaLabel="육성 목표 대상" placeholder="인격 또는 E.G.O 선택" searchPlaceholder="이름 · 수감자 검색" disabled={disabled} /><Button type="button" disabled={disabled || !target || state.goals.length >= 100 || state.goals.some((goal) => `${goal.kind}:${goal.targetId}` === target)} onClick={addGoal}>목표 추가</Button></div>
      <div className="flex flex-wrap items-center gap-3"><Button type="button" variant="outline" size="content" disabled={disabled || !selectedDeck} onClick={() => onChange(addSelectedDeckGoals(catalog, state))}>현재 덱 육성 계획</Button><span className="min-w-0 text-xs text-muted-foreground">{selectedDeck ? `${selectedDeck.name} · 최대 레벨 / 4단계 (기존 상위 단계 유지)` : "편성에서 사용할 덱을 선택하세요."}</span></div>
      <div className="flex items-center gap-3"><Switch id="limbus-include-dispense" checked={includeDispense} onCheckedChange={setIncludeDispense} /><Label htmlFor="limbus-include-dispense" className="leading-snug">미보유 대상의 정가 비용도 포함</Label></div>
      {state.goals.length === 0 ? <p className="rounded-lg bg-muted/50 p-4 text-sm text-muted-foreground">육성 목표가 없습니다. 대상을 추가하거나 현재 덱에서 계획을 만드세요.</p> : <div className="space-y-3">{state.goals.map((goal) => {
        const cost = calculateGoalCost(catalog, state, goal, { includeDispense });
        const entry = goal.kind === "identity" ? catalog.identities.find((identity) => identity.id === goal.targetId) : catalog.egos.find((ego) => ego.id === goal.targetId);
        const cap = goal.kind === "identity" ? catalog.identities.find((identity) => identity.id === goal.targetId)?.maxUptie ?? 4 : catalog.egos.find((ego) => ego.id === goal.targetId)?.maxThreadspin ?? 4;
        return <article key={goal.id} className="min-w-0 space-y-3 rounded-lg border p-3">
          <div className="flex min-w-0 items-start gap-3">{entry && <CatalogImage src={entry.image} alt={entry.name} className="w-16 shrink-0" sizes="64px" />}<div className="min-w-0 flex-1"><h4 className="break-words font-medium">{cost.name}</h4><p className="mt-1 text-xs text-muted-foreground">{cost.owned ? `현재 ${goal.kind === "identity" ? `Lv.${cost.currentLevel} · ` : ""}${cost.currentStage}단계` : "미보유 · Lv.1 / 1단계 가정"}</p></div><Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => onChange({ ...state, goals: state.goals.filter((entry) => entry.id !== goal.id) })} aria-label={`${cost.name} 목표 제거`}>제거</Button></div>
          <div className="grid grid-cols-2 gap-3">{goal.kind === "identity" && <NumberField label="목표 레벨" min={1} max={catalog.growth.levelCap} value={goal.level} disabled={disabled} onChange={(level) => onChange({ ...state, goals: state.goals.map((entry) => entry.id === goal.id ? { ...entry, level } : entry) })} />}<NumberField label={goal.kind === "identity" ? "목표 동기화" : "목표 해석"} min={1} max={cap} value={goal.uptie} disabled={disabled} onChange={(uptie) => onChange({ ...state, goals: state.goals.map((entry) => entry.id === goal.id ? { ...entry, uptie } : entry) })} /></div>
          {cost.error ? <p role="alert" className="text-sm text-destructive">{cost.error}</p> : <p className="text-xs leading-relaxed text-muted-foreground">{goal.kind === "identity" && `경험치 ${format(cost.xp)} · `}끈 {format(cost.thread)} · {sinnerName(cost.sinnerId)} 파편 {format(cost.shards)}{cost.dispenseShards > 0 && ` (정가 ${format(cost.dispenseShards)} 포함)`} · 실타래 {format(cost.spinchains)}</p>}
        </article>;
      })}</div>}
    </section>

    <section className={panel} aria-label="보유 재화"><div><h3 className="font-semibold">보유 재화</h3><p className="mt-1 text-xs text-muted-foreground">경험치는 티켓을 환산한 경험치 총량입니다. 재화는 전체 계획에서 한 번만 차감합니다.</p></div><div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{([
      ["exp", "경험치 총량"], ["thread", "끈"], ["spinchains", "실타래"], ["modules", "엔케팔린 모듈"], ["crates", "자아 파편 선택 상자"], ["lunacy", "광기"],
    ] as const).map(([key, label]) => <NumberField key={key} label={label} value={state.resources[key]} disabled={disabled} onChange={(value) => onChange({ ...state, resources: { ...state.resources, [key]: value } })} />)}</div><div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">{LIMBUS_SINNERS.map((name, index) => <NumberField key={name} label={`${name} 파편`} value={state.resources.shards[String(index + 1)] ?? 0} disabled={disabled} onChange={(value) => onChange({ ...state, resources: { ...state.resources, shards: { ...state.resources.shards, [String(index + 1)]: value } } })} />)}</div></section>

    <section className={panel} aria-label="육성 비용 합계"><h3 className="font-semibold">계획 합계</h3>{plan.errors.length > 0 && <div role="alert" className="space-y-1 rounded-lg bg-destructive/10 p-3 text-sm text-destructive"><p>아래 항목을 해결해야 전체 비용이 완성됩니다. 계산 가능한 목표만 합산했습니다.</p>{plan.errors.map((error, index) => <p key={`${index}-${error}`}>{error}</p>)}</div>}
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-3">{[["경험치", plan.total.xp, plan.missing.xp], ["끈", plan.total.thread, plan.missing.thread], ["실타래", plan.total.spinchains, plan.missing.spinchains]].map(([name, total, missing]) => <div key={name} className="min-w-0 rounded-lg bg-muted/50 p-3"><dt className="text-xs text-muted-foreground">{name} 필요</dt><dd className="mt-1 break-words text-lg font-semibold tabular-nums">{format(Number(total))}</dd><dd className="mt-1 text-xs text-muted-foreground">부족 {format(Number(missing))}</dd></div>)}</dl>
      <div><h4 className="text-sm font-medium">수감자별 파편 · 상자 배분</h4><p className="mt-1 text-xs leading-relaxed text-muted-foreground">상자는 직접 배분한 수량만 반영합니다. 상자당 평균 2파편 추정이며 실제 개봉 결과와 다릅니다. 보유 {format(state.resources.crates)}상자 중 {format(plan.allocatedCrates)}상자 배분.</p></div>
      {Object.entries(plan.bySinner).length === 0 ? <p className="text-sm text-muted-foreground">목표를 추가하면 수감자별 파편을 함께 계산합니다.</p> : <div className="grid gap-3 sm:grid-cols-2">{Object.entries(plan.bySinner).map(([id, row]) => <div key={id} className="min-w-0 space-y-2 rounded-lg border p-3"><div className="flex flex-wrap justify-between gap-2 text-sm"><span className="font-medium">{sinnerName(Number(id))}</span><span>필요 {format(row.required)} · 보유 {format(row.owned)}</span></div><NumberField label={`${sinnerName(Number(id))} 상자 배분`} value={crateAllocation[id] ?? 0} max={state.resources.crates} onChange={(count) => setCrateAllocation({ ...crateAllocation, [id]: count })} /><p className="text-xs text-muted-foreground">파편 부족 {format(row.missing)} → 상자 추정 반영 후 {format(row.remaining)}</p></div>)}</div>}
      <p className="text-xs leading-relaxed text-muted-foreground">동일 대상의 중복 목표는 더 높은 목표 하나로 합산합니다. 목표 제거는 계획에서만 지우며, 보유 상태와 재화를 자동 변경하지 않습니다.</p>
    </section>

    <section className={panel} aria-label="거던 외 채광 계획"><h3 className="font-semibold">채광 소요량</h3><div className="grid min-w-0 gap-4 sm:grid-cols-2"><div className="space-y-3"><Label>경험치 채광</Label><SearchableSelect options={catalog.growth.xpLux.map((row) => ({ value: String(row.level), label: `권장 레벨 ${row.level} · ${format(row.experience)} XP` }))} value={xpLevel} onValueChange={setXpLevel} ariaLabel="경험치 채광 단계" disabled={catalog.growth.xpLux.length === 0} /><div className="flex items-center gap-3"><Switch id="limbus-skip-xp" checked={skipXp} onCheckedChange={setSkipXp} /><Label htmlFor="limbus-skip-xp">경험치 건너뛰기</Label></div><p className="text-sm">{xpRuns ? `${format(xpRuns.runs)}회 · 모듈 ${format(xpRuns.modules)}` : "채광 자료가 없어 계산할 수 없습니다."}</p></div><div className="space-y-3"><Label>끈 채광</Label><SearchableSelect options={catalog.growth.threadLux.map((row) => ({ value: String(row.level), label: `권장 레벨 ${row.level} · 기본 끈 ${format(row.thread)}` }))} value={threadLevel} onValueChange={setThreadLevel} ariaLabel="끈 채광 단계" disabled={catalog.growth.threadLux.length === 0} /><div className="flex flex-wrap gap-4"><div className="flex items-center gap-2"><Switch id="limbus-thread-bonus" checked={threadBonus} onCheckedChange={setThreadBonus} /><Label htmlFor="limbus-thread-bonus">일일 보너스</Label></div><div className="flex items-center gap-2"><Switch id="limbus-skip-thread" checked={skipThread} onCheckedChange={setSkipThread} /><Label htmlFor="limbus-skip-thread">끈 건너뛰기</Label></div></div><p className="text-sm">{threadRuns ? `${format(threadRuns.runs)}회 · 모듈 ${format(threadRuns.modules)}` : "채광 자료가 없어 계산할 수 없습니다."}</p></div></div><p className="rounded-lg bg-muted/50 p-3 text-sm">총 모듈 {format(farmingModules)} · 보유 차감 후 부족 {format(missingModules)}{threadBonus && threadRuns && threadRuns.runs > 0 ? ` · 끈 보너스 하루 3회 가정: 최소 ${format(Math.ceil(threadRuns.runs / 3))}일` : ""}</p><p className="text-xs leading-relaxed text-muted-foreground">XP와 끈 채광 모듈을 합친 뒤 보유 모듈을 한 번 차감합니다. 건너뛰기는 모듈 2배를 사용합니다. 실타래·파편 수급은 포함하지 않습니다.</p><Collapsible className="text-xs leading-relaxed text-muted-foreground"><CollapsibleTrigger asChild><Button type="button" variant="ghost" size="content">비용 자료 기준</Button></CollapsibleTrigger><CollapsibleContent><p className="mt-2">{catalog.growth.sourceNote}</p></CollapsibleContent></Collapsible></section>
  </div>;
}

function ClashCalculator() {
  const initial = { basePower: 4, coinPower: 3, coins: 3, sanity: 0, modifier: 0 };
  const [left, setLeft] = useState<LimbusClashSide>({ ...initial });
  const [right, setRight] = useState<LimbusClashSide>({ ...initial });
  const result = calculateClashProbability(left, right);
  return <section className={panel} aria-label="합 확률 계산"><div><h3 className="font-semibold">일반 코인 합 확률</h3><p className="mt-1 text-sm text-muted-foreground">양수·음수 코인의 모든 앞면 조합을 계산합니다. 정신력에 따른 앞면 확률은 5~95%, 무승부는 다시 굴리며 99회까지 결판이 나지 않으면 무효입니다.</p></div><div className="grid min-w-0 gap-4 lg:grid-cols-2">{([{ label: "아군", side: left, setSide: setLeft }, { label: "상대", side: right, setSide: setRight }]).map(({ label, side, setSide }) => <div key={label} className="min-w-0 space-y-3 rounded-lg border p-3"><h4 className="font-medium">{label}</h4><div className="grid grid-cols-2 gap-3"><NumberField label={`${label} 기본 위력`} value={side.basePower} min={0} max={1_000} onChange={(basePower) => setSide({ ...side, basePower })} /><NumberField label={`${label} 코인 위력`} value={side.coinPower} min={-100} max={100} onChange={(coinPower) => setSide({ ...side, coinPower })} /><NumberField label={`${label} 코인 수`} value={side.coins} min={1} max={7} onChange={(coins) => setSide({ ...side, coins })} /><NumberField label={`${label} 정신력`} value={side.sanity} min={-45} max={45} onChange={(sanity) => setSide({ ...side, sanity })} /><NumberField label={`${label} 위력 보정`} value={side.modifier ?? 0} min={-100} max={100} onChange={(modifier) => setSide({ ...side, modifier })} /></div></div>)}</div><dl aria-live="polite" className="grid grid-cols-3 gap-2">{[["아군 승리", result.win], ["상대 승리", result.lose], ["99회 무효", result.void]].map(([name, chance]) => <div key={name} className="min-w-0 rounded-lg bg-muted/50 p-3"><dt className="text-xs text-muted-foreground">{name}</dt><dd className="mt-1 break-words text-lg font-semibold tabular-nums">{percentage(Number(chance))}</dd></div>)}</dl><p className="text-xs leading-relaxed text-muted-foreground">스킬마다 동일한 위력의 일반 코인을 가정합니다. 특수·재사용·파괴 불가(붉은) 코인, 조건부 효과, 마비, 자동 공격 레벨 보정은 지원하지 않습니다. 필요한 확정 위력 보정만 직접 입력하세요. <a href="https://limbuscompany.wiki.gg/wiki/Battles" target="_blank" rel="noreferrer" className="underline">합 규칙 참고</a></p></section>;
}

function ExtractionCalculator({ lunacy }: { lunacy: number }) {
  const [probability, setProbability] = useState("1");
  const [draws, setDraws] = useState("100");
  const id = useId();
  const p = probability.trim() === "" ? NaN : Number(probability);
  const n = draws.trim() === "" ? NaN : Number(draws);
  let result: ReturnType<typeof calculateExtractionChance> | null = null;
  try { result = calculateExtractionChance(p, n); } catch { /* Invalid drafts remain visible for correction. */ }
  return <section className={panel} aria-label="독립 추출 확률 계산"><div><h3 className="font-semibold">원하는 대상 1개 이상 얻을 확률</h3><p className="mt-1 text-sm text-muted-foreground">매회 같은 확률로 독립 시행한다는 가정의 추정입니다. 입력한 확률을 사용하며 게임의 공식 추출 확률을 뜻하지 않습니다.</p></div><div className="grid grid-cols-2 gap-4"><div className="space-y-2"><Label htmlFor={`${id}-probability`}>1회 성공 확률 (%)</Label><Input id={`${id}-probability`} type="number" min={0} max={100} step="any" value={probability} onChange={(event) => setProbability(event.target.value)} aria-invalid={!result} /></div><div className="space-y-2"><Label htmlFor={`${id}-draws`}>추출 횟수</Label><Input id={`${id}-draws`} type="number" min={0} max={1_000_000} value={draws} onChange={(event) => setDraws(event.target.value)} aria-invalid={!result} /></div></div>{result ? <dl aria-live="polite" className="grid grid-cols-2 gap-3">{[["1개 이상 성공", percentage(result.atLeastOne)], ["첫 성공까지 평균", result.expectedDraws === null ? p === 0 ? "성공 불가" : "수치 범위 초과" : `${format(result.expectedDraws)}회`], ["성공 확률 90% 도달", result.draws90 === null ? p === 0 ? "도달 불가" : "수치 범위 초과" : `${format(result.draws90)}회`], ["성공 확률 95% 도달", result.draws95 === null ? p === 0 ? "도달 불가" : "수치 범위 초과" : `${format(result.draws95)}회`]].map(([name, value]) => <div key={name} className="min-w-0 rounded-lg bg-muted/50 p-3"><dt className="text-xs text-muted-foreground">{name}</dt><dd className="mt-1 break-words font-semibold tabular-nums">{value}</dd></div>)}</dl> : <p role="alert" className="text-sm text-destructive">확률은 0~100%, 횟수는 0~1,000,000의 정수로 입력하세요.</p>}<p className="text-sm text-muted-foreground">기록한 보유 광기: {format(lunacy)}. 추출 재화 소모는 자동 반영하지 않습니다.</p><p className="text-xs leading-relaxed text-muted-foreground">확률식 1−(1−p)ⁿ. 이미 보유한 E.G.O의 추출 풀 제거, 확정 추출, 천장·이상, 이벤트 및 확률 변화는 반영하지 않습니다. 평균 횟수는 성공을 보장하는 횟수가 아닙니다.</p></section>;
}
