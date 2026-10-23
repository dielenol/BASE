"use client";

import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { fgoSummonPlanningSchema } from "@/modules/fgo/summon-schemas";
import { fgoDateKey, newFgoSummonTarget, type FgoSummonIncome, type FgoSummonPlanning, type FgoSummonTarget } from "@/modules/fgo/summon-types";
import { projectFgoSummons, FGO_SUMMON_RULE_SOURCES } from "@/modules/fgo/summon-planning";
import { FgoEmpty, FgoNumber, FgoSelect, fgoNumber, useFgoConfirm } from "./primitives";

export function FgoSummonPlanner({ planning, disabled, onChange, onInputValidityChange }: {
  planning: FgoSummonPlanning; disabled: boolean; onChange: (value: FgoSummonPlanning) => void;
  onInputValidityChange: (valid: boolean) => void;
}) {
  const [invalidRates, setInvalidRates] = useState<Record<string, boolean>>({});
  const [invalidNumbers, setInvalidNumbers] = useState<Record<string, boolean>>({});
  function numberValidity(id: string, isValid: boolean) { setInvalidNumbers((value) => value[id] === !isValid ? value : { ...value, [id]: !isValid }); }
  const invalidNumber = Object.entries(invalidNumbers).some(([id, invalid]) => invalid && (id.startsWith("wallet:") || planning.income.some((row) => id.startsWith(`income:${row.id}:`)) || planning.targets.some((row) => id.startsWith(`target:${row.id}:`))));
  const { ask, confirmation } = useFgoConfirm();
  const invalid = Object.entries(invalidRates).some(([id, invalid]) => invalid && planning.targets.some((target) => target.id === id));
  const validation = fgoSummonPlanningSchema.safeParse(planning);
  const valid = validation.success && !invalid && !invalidNumber;
  const projection = valid ? projectFgoSummons(planning) : null;
  useEffect(() => { onInputValidityChange(valid); }, [onInputValidityChange, valid]);
  function income(id: string, update: Partial<FgoSummonIncome>) { onChange({ ...planning, income: planning.income.map((row) => row.id === id ? { ...row, ...update } : row) }); }
  function target(id: string, update: Partial<FgoSummonTarget>) { onChange({ ...planning, targets: planning.targets.map((row) => row.id === id ? { ...row, ...update } : row) }); }
  return <div className="space-y-6">
    <Alert><AlertTitle>일반 단독 SSR 픽업 예상</AlertTitle><AlertDescription>일반 단독 SSR 픽업만 지원합니다. 유료 일일 단차·복주머니·특수 소환은 제외됩니다. 기본 0.8%는 가정이며 해당 배너의 실제 확률로 수정하세요. 결과는 계획용 예상이며 실제 지출이 아닙니다.</AlertDescription></Alert>
    {!valid && <Alert variant="destructive"><AlertTitle>입력 내용을 확인해 주세요</AlertTitle><AlertDescription>{invalidNumber ? "재화와 진행 횟수를 각 필드에 표시된 범위의 정수로 입력하세요." : invalid ? "픽업 확률은 0~100% 사이, 소수 넷째 자리까지 입력하세요." : "목표·수급 이름은 1~160자로 입력하고 날짜와 반복 종료일을 확인하세요."} 입력 오류를 수정하기 전에는 변경 저장과 계산을 보류합니다.</AlertDescription></Alert>}
    <section className="space-y-4 rounded-xl border bg-card p-4">
      <h2 className="text-lg font-semibold">현재 소환 재화</h2>
      <p className="text-xs text-muted-foreground">수급은 기준일 다음 날부터 목표일까지 더합니다. 이미 받은 보상은 현재 재화에 포함하세요.</p>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><label className="grid min-w-0 gap-1.5 text-xs text-muted-foreground">재화 기준일<DatePicker ariaLabel="재화 기준일" value={planning.wallet.asOfDate} disabled={disabled} onValueChange={(asOfDate) => onChange({ ...planning, wallet: { ...planning.wallet, asOfDate } })} /></label>{([['quartz', '성정석'], ['tickets', '호부'], ['fragments', '성정편']] as const).map(([key, label]) => <FgoNumber key={key} label={`현재 ${label}`} onValidityChange={(valid) => numberValidity(`wallet:${key}`, valid)} value={planning.wallet[key]} max={1_000_000} disabled={disabled} onChange={(value) => onChange({ ...planning, wallet: { ...planning.wallet, [key]: value } })} />)}</div>
      {!planning.wallet.asOfDate && <p role="status" className="text-sm text-muted-foreground">재화 기준일을 선택하면 목표별 예상 소환을 계산합니다.</p>}
    </section>
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">예상 수급</h2><Button variant="outline" disabled={disabled || planning.income.length >= 64} onClick={() => onChange({ ...planning, income: [...planning.income, { id: crypto.randomUUID(), title: "예상 수급", date: fgoDateKey(), frequency: "once", until: null, quartz: 0, tickets: 0, fragments: 0 }] })}><Plus />수급 추가</Button></div>
      <p className="text-xs leading-relaxed text-muted-foreground">반복 수급은 예상만 반영합니다. 월 반복은 최초 등록 날짜를 기준으로 하며 해당 일이 없으면 월말에 반영합니다. 반복 종료일을 비우면 목표일까지 계속됩니다.</p>
      {!planning.income.length && <FgoEmpty title="예상 수급을 등록하세요" description="로그인 보상, 주간 임무, 이벤트 보상을 직접 기록할 수 있어요." />}
      {planning.income.map((row, index) => <article key={row.id} className="space-y-4 rounded-xl border bg-card p-4" aria-label={`수급 ${index + 1}`}>
        <div className="flex items-end gap-3"><label className="grid min-w-0 flex-1 gap-1.5 text-xs text-muted-foreground">수급 이름<Input aria-label={`수급 ${index + 1} 이름`} value={row.title} maxLength={160} disabled={disabled} onChange={(event) => income(row.id, { title: event.target.value })} /></label><Button variant="ghost" disabled={disabled} onClick={() => ask(`“${row.title}” 수급을 삭제할까요?`, () => onChange({ ...planning, income: planning.income.filter((item) => item.id !== row.id) }))}>삭제</Button></div>
        <div className="grid gap-3 sm:grid-cols-3"><label className="grid min-w-0 gap-1.5 text-xs text-muted-foreground">수급 시작일<DatePicker ariaLabel={`수급 ${index + 1} 시작일`} value={row.date} required disabled={disabled} onValueChange={(date) => income(row.id, { date })} /></label><label className="grid min-w-0 gap-1.5 text-xs text-muted-foreground">반복<FgoSelect label={`수급 ${index + 1} 반복`} value={row.frequency} disabled={disabled} onChange={(frequency) => income(row.id, { frequency: frequency as FgoSummonIncome["frequency"], until: frequency === "once" ? null : row.until })} options={[{ value: "once", label: "한 번" }, { value: "weekly", label: "매주" }, { value: "monthly", label: "매월" }]} /></label><label className="grid min-w-0 gap-1.5 text-xs text-muted-foreground">반복 종료일 (선택)<DatePicker ariaLabel={`수급 ${index + 1} 종료일`} value={row.until ?? ""} disabled={disabled || row.frequency === "once"} onValueChange={(until) => income(row.id, { until: until || null })} /></label></div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">{([['quartz', '성정석'], ['tickets', '호부'], ['fragments', '성정편']] as const).map(([key, label]) => <FgoNumber key={key} label={`수급 ${index + 1} ${label}`} onValidityChange={(valid) => numberValidity(`income:${row.id}:${key}`, valid)} value={row[key]} max={1_000_000} disabled={disabled} onChange={(value) => income(row.id, { [key]: value })} />)}</div>
      </article>)}
    </section>
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">소환 목표·예산</h2><Button variant="outline" disabled={disabled || planning.targets.length >= 64} onClick={() => onChange({ ...planning, targets: [...planning.targets, newFgoSummonTarget(crypto.randomUUID(), fgoDateKey())] })}><Plus />목표 추가</Button></div>
      <p className="text-xs leading-relaxed text-muted-foreground">목표일 순서로 예산을 배정하며 같은 날에는 등록 순서로 차감합니다. 재화가 부족하면 가용 범위만 계산합니다. 확정 보장은 해당 픽업의 규칙을 확인한 경우에만 켜세요.</p>
      {!planning.targets.length && <FgoEmpty title="준비할 픽업을 추가하세요" description="일정에서 픽업을 연결하거나 직접 목표와 예산을 등록할 수 있어요." />}
      {planning.targets.map((row, index) => <article key={row.id} className="space-y-4 rounded-xl border bg-card p-4" aria-label={`목표 ${index + 1}`}>
        <div className="flex items-end gap-3"><label className="grid min-w-0 flex-1 gap-1.5 text-xs text-muted-foreground">목표 이름<Input aria-label={`목표 ${index + 1} 이름`} value={row.title} maxLength={160} disabled={disabled} onChange={(event) => target(row.id, { title: event.target.value })} /></label><Button variant="ghost" disabled={disabled} onClick={() => ask(`“${row.title}” 소환 목표를 삭제할까요?`, () => onChange({ ...planning, targets: planning.targets.filter((item) => item.id !== row.id) }))}>삭제</Button></div>
        {row.sourceId && <p className="break-words text-xs text-muted-foreground">{planning.schedules.find((schedule) => `manual:${schedule.id}` === row.sourceId)?.confidence === "estimated" ? "직접 등록 · 예상 일정에서 연결한 목표" : "일정에서 연결한 목표"} · 일정이 바뀌면 목표 날짜도 확인하세요.</p>}
        <div className="grid gap-3 sm:grid-cols-3"><label className="grid min-w-0 gap-1.5 text-xs text-muted-foreground">목표일<DatePicker ariaLabel={`목표 ${index + 1} 날짜`} value={row.date} required disabled={disabled} onValueChange={(date) => target(row.id, { date })} /></label><FgoNumber label={`목표 ${index + 1} 성정석 예산`} onValidityChange={(valid) => numberValidity(`target:${row.id}:quartz`, valid)} value={row.quartz} max={1_000_000} disabled={disabled} onChange={(quartz) => target(row.id, { quartz })} /><FgoNumber label={`목표 ${index + 1} 호부 예산`} onValidityChange={(valid) => numberValidity(`target:${row.id}:tickets`, valid)} value={row.tickets} max={1_000_000} disabled={disabled} onChange={(tickets) => target(row.id, { tickets })} /></div>
        <div className="grid gap-3 sm:grid-cols-3"><FgoNumber label={`목표 ${index + 1} 보너스 진행 (0~9)`} onValidityChange={(valid) => numberValidity(`target:${row.id}:bonusProgress`, valid)} value={row.bonusProgress} max={9} disabled={disabled} onChange={(bonusProgress) => target(row.id, { bonusProgress })} /><FgoNumber label={`목표 ${index + 1} 천장 진행 (0~329)`} onValidityChange={(valid) => numberValidity(`target:${row.id}:pityProgress`, valid)} value={row.pityProgress} max={329} disabled={disabled} onChange={(pityProgress) => target(row.id, { pityProgress })} /><RateInput key={row.id} label={`목표 ${index + 1} 픽업 확률 (%)`} value={row.ratePercent} disabled={disabled} onChange={(ratePercent) => target(row.id, { ratePercent })} onValidityChange={(isValid) => setInvalidRates((value) => value[row.id] === !isValid ? value : { ...value, [row.id]: !isValid })} /></div>
        <label className="flex items-start gap-3 text-sm"><Checkbox aria-label={`목표 ${index + 1} 확정 보장 적용`} checked={row.guarantee} disabled={disabled} onCheckedChange={(guarantee) => target(row.id, { guarantee: guarantee === true })} /><span>확정 보장 적용 (해당 픽업의 천장 규칙 확인)</span></label>
        {projection?.targets.find((item) => item.target.id === row.id) && <SummonResult result={projection.targets.find((item) => item.target.id === row.id)!} />}

      </article>)}
    </section>
    <div className="space-y-2 border-t pt-4 text-xs text-muted-foreground"><p>게임 내 배너의 안내와 확률표를 우선 확인하세요.</p><div className="flex flex-wrap gap-3">{FGO_SUMMON_RULE_SOURCES.map((source) => <a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">{source.label}</a>)}</div></div>
    {confirmation}
  </div>;
}

function RateInput({ label, value, disabled, onChange, onValidityChange }: { label: string; value: number; disabled: boolean; onChange: (value: number) => void; onValidityChange: (valid: boolean) => void }) {
  const [input, setInput] = useState({ value, text: String(value) });
  const text = input.value === value ? input.text : String(value);
  const valid = /^\d+(\.\d{0,4})?$/.test(text) && Number(text) <= 100;
  return <label className="grid min-w-0 gap-1.5 text-xs text-muted-foreground"><span>{label}</span><Input aria-label={label} aria-invalid={!valid} value={text} inputMode="decimal" disabled={disabled} onChange={(event) => { const next = event.target.value; const isValid = /^\d+(\.\d{0,4})?$/.test(next) && Number(next) <= 100; setInput({ value: isValid ? Number(next) : value, text: next }); onValidityChange(isValid); if (isValid && Number(next) !== value) onChange(Number(next)); }} />{!valid && <span role="alert" className="text-destructive">0~100%, 소수 넷째 자리까지 입력하세요.</span>}</label>;
}

function SummonResult({ result }: { result: ReturnType<typeof projectFgoSummons>["targets"][number] }) {
  if (result.past) return <p className="text-sm text-muted-foreground">기준일 이전 목표여서 재화 배정과 계산에서 제외됩니다.</p>;
  return <div className="space-y-3 rounded-lg bg-muted/40 p-3" aria-label={`${result.target.title} 예상 결과`}>
    <dl className="grid gap-3 text-sm sm:grid-cols-2">
      {[
        ["가용 소환", `${fgoNumber(result.totalPulls)}회 (기본 ${fgoNumber(result.basePulls)} + 보너스 ${fgoNumber(result.bonusPulls)})`],
        ["요청 예산 소환", `${fgoNumber(result.requestedPulls)}회`],
        ["픽업 최소 1기 확률", `${(result.pickupProbability * 100).toLocaleString("ko-KR", { maximumFractionDigits: 4 })}%`],
        ["확정 보장", result.drawsToGuarantee === null ? "적용하지 않음" : `${result.guaranteeReached ? "계획 내 도달" : "계획 내 미도달"} · ${result.drawsToGuarantee}회 필요 (일반 소환 ${result.basePullsToGuarantee}회)`],
        ["목표일 가용 재화", `성정석 ${fgoNumber(result.available.quartz)} · 호부 ${fgoNumber(result.available.tickets)} · 성정편 ${fgoNumber(result.available.fragments)}`],
        ["배정 후 재화", `성정석 ${fgoNumber(result.remaining.quartz)} · 호부 ${fgoNumber(result.remaining.tickets)} · 성정편 ${fgoNumber(result.remaining.fragments)}`],
      ].map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-words tabular-nums">{value}</dd></div>)}
    </dl>
    {(result.shortfall.quartz > 0 || result.shortfall.tickets > 0) && <p className="text-sm text-amber-700 dark:text-amber-300">예산 부족 · 성정석 {fgoNumber(result.shortfall.quartz)}개 / 호부 {fgoNumber(result.shortfall.tickets)}장. 가용 재화만 배정했어요.</p>}
  </div>;
}
