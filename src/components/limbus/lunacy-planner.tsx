"use client";

import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Switch } from "@/components/ui/switch";
import { createLunacyPlan, forecastLunacy, lunacyEntrySchema, lunacyPlanSchema, type LunacyEntry, type LunacyPlan } from "@/modules/limbus/lunacy";
import type { LimbusWorkspace } from "@/modules/limbus/workspace";

type Props = { state: LimbusWorkspace; onChange: (next: LimbusWorkspace) => void; disabled: boolean };
const format = (value: number) => value.toLocaleString("ko-KR");
const panel = "min-w-0 space-y-4 rounded-xl border bg-card p-4";
const frequencies = [{ value: "once", label: "한 번" }, { value: "daily", label: "매일" }, { value: "weekly", label: "매주 (시작일 요일)" }];

export function LimbusLunacyPlanner({ state, onChange, disabled }: Props) {
  const [error, setError] = useState("");
  const plan = state.lunacyPlan;
  if (!plan) return <section className={panel} aria-label="광기 수급·지출 계획"><h3 className="font-semibold">목표일까지 광기가 얼마나 모일까요?</h3><p className="text-sm text-muted-foreground">시작 잔액에 날짜별 수입과 지출을 더해 목표 추출 예산을 계산합니다. 수입·지출은 한 번, 매일, 매주로 반복할 수 있고 작업 공간과 함께 저장됩니다.</p><Button type="button" size="content" disabled={disabled} onClick={() => onChange({ ...state, lunacyPlan: createLunacyPlan(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()), state.resources.lunacy) })}>광기 계획 만들기</Button></section>;
  const forecast = forecastLunacy(plan);
  function update(next: LunacyPlan) {
    if (disabled) return;
    const parsed = lunacyPlanSchema.safeParse(next);
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "계획을 확인하세요."); return; }
    setError("");
    onChange({ ...state, lunacyPlan: parsed.data });
  }
  return <div className="min-w-0 space-y-4">
    <section className={panel} aria-label="광기 수급·지출 계획"><div><h3 className="font-semibold">광기 수급·지출 계획</h3><p className="mt-1 text-sm text-muted-foreground">시작일의 수입·지출 반영 전 잔액입니다. 한국 날짜 기준, 시작일과 목표일 모두 포함해 최대 365일을 계산합니다.</p></div>
      <div className="grid min-w-0 gap-4 sm:grid-cols-2"><DateField label="계획 시작일" value={plan.startDate} disabled={disabled} onChange={(startDate) => update({ ...plan, startDate })} /><DateField label="목표 날짜" value={plan.targetDate} min={plan.startDate} disabled={disabled} onChange={(targetDate) => update({ ...plan, targetDate })} /><AmountField label="시작 광기" value={plan.startingBalance} disabled={disabled} onChange={(startingBalance) => update({ ...plan, startingBalance })} /><AmountField label="목표 추출 횟수" value={plan.targetDraws} max={10_000} disabled={disabled} onChange={(targetDraws) => update({ ...plan, targetDraws })} /></div>
      <div className="flex flex-wrap items-center gap-3"><Button type="button" variant="outline" size="content" disabled={disabled} onClick={() => update({ ...plan, startingBalance: state.resources.lunacy })}>보유 광기 불러오기</Button><span className="text-xs text-muted-foreground">현재 기록 {format(state.resources.lunacy)} · 자동 동기화하지 않음</span></div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <p className="text-xs leading-relaxed text-muted-foreground">유료·무료를 합친 광기 예산입니다. 일반 추출 1회 130광기를 사용하며, 유료 할인·티켓은 포함하지 않습니다. 목표 추출 비용은 아래 일정에 중복 입력하지 마세요.</p>
    </section>
    <section className={panel} aria-label="광기 예상 잔액"><h3 className="font-semibold">목표일까지의 예상</h3><dl aria-live="polite" className="grid grid-cols-2 gap-3 lg:grid-cols-3">{[
      ["예상 수입", `+${format(forecast.income)}`], ["예정 지출", `−${format(forecast.expense)}`], ["목표일 잔액", format(forecast.endingBalance)], ["일반 추출 가능", `${format(forecast.affordableDraws)}회`], ["목표 추출 예산", format(forecast.targetCost)], ["추가 필요 광기", format(forecast.targetShortage)],
    ].map(([label, value]) => <div key={label} className="min-w-0 rounded-lg bg-muted/50 p-3"><dt className="text-xs leading-snug text-muted-foreground">{label}</dt><dd className="mt-2 break-words font-semibold tabular-nums">{value}</dd></div>)}</dl>
      <p className="text-sm">목표 {format(plan.targetDraws)}회 추출 후 예상 잔액: <strong className={forecast.afterTargetBalance < 0 ? "text-destructive" : ""}>{format(forecast.afterTargetBalance)}</strong></p>
      {forecast.firstShortfall && <p role="status" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{forecast.firstShortfall}부터 일 마감 잔액이 부족합니다. 이후 수입이 생기더라도 이 날짜의 지출을 먼저 조정하세요.</p>}
      <p className="text-xs leading-relaxed text-muted-foreground">예정된 보상을 모두 수령한다는 가정입니다. 미래 보상과 추출 대상 획득을 보장하지 않으며, 게임 내 잔액을 변경하지 않습니다.</p>
    </section>
    <EntryEditor key={`${plan.startDate}:${plan.targetDate}`} plan={plan} disabled={disabled} onChange={update} />
    <section className={panel} aria-label="날짜별 광기 잔액"><Collapsible><CollapsibleTrigger asChild><Button type="button" variant="outline" size="content">날짜별 잔액 보기 ({forecast.days.length}일)</Button></CollapsibleTrigger><CollapsibleContent className="mt-4 space-y-2">{forecast.days.map((day) => <div key={day.date} className="grid min-w-0 gap-1 rounded-lg bg-muted/40 p-3 text-sm sm:grid-cols-[8rem_minmax(0,1fr)_auto]"><span className="font-medium tabular-nums">{day.date}</span><span className="min-w-0 break-words text-xs leading-relaxed text-muted-foreground">수입 +{format(day.income)} · 지출 −{format(day.expense)}{day.entryIds.length > 0 && <span className="block">{day.entryIds.map((id) => plan.entries.find((entry) => entry.id === id)?.name).join(" · ")}</span>}</span><span className={`break-words font-medium tabular-nums ${day.balance < 0 ? "text-destructive" : ""}`}>잔액 {format(day.balance)}</span></div>)}</CollapsibleContent></Collapsible></section>
  </div>;
}

function DateField({ label, value, min, disabled, onChange }: { label: string; value: string; min?: string; disabled: boolean; onChange: (value: string) => void }) {
  const id = useId();
  return <div className="min-w-0 space-y-2"><Label htmlFor={id}>{label}</Label><DatePicker id={id} ariaLabel={label} value={value} minValue={min} required disabled={disabled} onValueChange={onChange} /></div>;
}

function AmountField({ label, value, max = 1_000_000_000, disabled, onChange }: { label: string; value: number; max?: number; disabled: boolean; onChange: (value: number) => void }) {
  const id = useId();
  const [draft, setDraft] = useState({ value, text: String(value) });
  const text = draft.value === value ? draft.text : String(value);
  const valid = text !== "" && Number.isSafeInteger(Number(text)) && Number(text) >= 0 && Number(text) <= max;
  return <div className="min-w-0 space-y-2"><Label htmlFor={id}>{label}</Label><Input id={id} type="number" required min={0} max={max} value={text} disabled={disabled} aria-invalid={!valid} onBlur={() => { if (!valid) setDraft({ value, text: String(value) }); }} onChange={(event) => {
    const raw = event.target.value;
    const number = Number(raw);
    const accepted = raw !== "" && Number.isSafeInteger(number) && number >= 0 && number <= max;
    setDraft({ value: accepted ? number : value, text: raw });
    if (accepted) onChange(number);
  }} /></div>;
}

function EntryEditor({ plan, onChange, disabled }: { plan: LunacyPlan; onChange: (plan: LunacyPlan) => void; disabled: boolean }) {
  const blank = (): LunacyEntry => ({ id: "", name: "", kind: "income", amount: 0, frequency: "once", startDate: plan.startDate, endDate: null });
  const [draft, setDraft] = useState<LunacyEntry>(blank);
  const [error, setError] = useState("");
  const [editorVersion, setEditorVersion] = useState(0);
  const id = useId();
  function reset() { setDraft(blank()); setError(""); setEditorVersion((value) => value + 1); }
  function save() {
    if (disabled) return;
    const parsed = lunacyEntrySchema.safeParse({ ...draft, id: draft.id || crypto.randomUUID() });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "입력한 내용을 확인하세요."); return; }
    const entries = draft.id ? plan.entries.map((entry) => entry.id === draft.id ? parsed.data : entry) : [...plan.entries, parsed.data];
    if (entries.length > 100) { setError("수입·지출은 최대 100개까지 등록할 수 있습니다."); return; }
    onChange({ ...plan, entries });
    reset();
  }
  return <section className={panel} aria-label="광기 수입·지출 일정"><h3 className="font-semibold">수입·지출 일정</h3>
    <p className="text-xs leading-relaxed text-muted-foreground">매주는 최초 수령일로부터 7일 간격입니다. 이번 주에 이미 받은 보상은 다음 수령일부터 입력하세요. 아래 예시는 금액·날짜를 확인한 뒤 추가합니다.</p>
    <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" size="content" disabled={disabled} onClick={() => { reset(); setDraft({ ...blank(), name: "주간 보너스 (750 가정)", amount: 750, frequency: "weekly" }); }}>주간 보너스 예시</Button><Button type="button" variant="outline" size="content" disabled={disabled} onClick={() => { reset(); setDraft({ ...blank(), name: "점검 보상 (300 가정)", amount: 300 }); }}>점검 보상 예시</Button><Button type="button" variant="outline" size="content" disabled={disabled} onClick={() => { reset(); setDraft({ ...blank(), name: "일일 충전", kind: "expense", frequency: "daily" }); }}>일일 지출 예시</Button></div>
    <form key={editorVersion} className="min-w-0 space-y-4 rounded-lg border p-3" aria-label={draft.id ? "일정 수정" : "새 일정"} onSubmit={(event) => { event.preventDefault(); save(); }}>
      <div className="space-y-2"><Label htmlFor={`${id}-name`}>일정 이름</Label><Input id={`${id}-name`} value={draft.name} maxLength={120} disabled={disabled} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="예: 다음 배너 20회 추출" /></div>
      <div className="grid min-w-0 gap-4 sm:grid-cols-2"><div className="min-w-0 space-y-2"><Label htmlFor={`${id}-kind`}>수입 / 지출</Label><SearchableSelect id={`${id}-kind`} ariaLabel="수입 또는 지출" value={draft.kind} onValueChange={(kind) => setDraft({ ...draft, kind: kind as LunacyEntry["kind"] })} disabled={disabled} options={[{ value: "income", label: "수입 (+)" }, { value: "expense", label: "지출 (−)" }]} /></div><AmountField label="일정 광기 금액" value={draft.amount} disabled={disabled} onChange={(amount) => setDraft({ ...draft, amount })} /><div className="min-w-0 space-y-2"><Label htmlFor={`${id}-frequency`}>반복 주기</Label><SearchableSelect id={`${id}-frequency`} ariaLabel="반복 주기" options={frequencies} value={draft.frequency} disabled={disabled} onValueChange={(frequency) => setDraft({ ...draft, frequency: frequency as LunacyEntry["frequency"], endDate: frequency === "once" ? null : draft.endDate })} /></div><DateField label="최초 수령·지출일" value={draft.startDate} disabled={disabled} onChange={(startDate) => setDraft({ ...draft, startDate })} /></div>
      {draft.frequency !== "once" && <div className="space-y-3"><div className="flex items-center gap-3"><Switch id={`${id}-until`} checked={draft.endDate !== null} disabled={disabled} onCheckedChange={(checked) => setDraft({ ...draft, endDate: checked ? (plan.targetDate >= draft.startDate ? plan.targetDate : draft.startDate) : null })} /><Label htmlFor={`${id}-until`}>반복 종료일 지정</Label></div>{draft.endDate && <DateField label="반복 종료일" value={draft.endDate} min={draft.startDate} disabled={disabled} onChange={(endDate) => setDraft({ ...draft, endDate })} />}</div>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}<div className="flex flex-wrap gap-2"><Button type="submit" size="content" disabled={disabled || (!draft.id && plan.entries.length >= 100)}>{draft.id ? "일정 수정 적용" : "일정 추가"}</Button><Button type="button" variant="ghost" size="content" disabled={disabled} onClick={reset}>입력 초기화</Button></div>
    </form>
    {plan.entries.length === 0 ? <p className="text-sm text-muted-foreground">등록된 일정이 없습니다.</p> : <div className="space-y-2">{plan.entries.map((entry) => <article key={entry.id} className="min-w-0 rounded-lg bg-muted/40 p-3"><div className="flex min-w-0 flex-wrap items-start justify-between gap-2"><h4 className="min-w-0 break-words font-medium">{entry.name}</h4><span className="shrink-0 tabular-nums">{entry.kind === "income" ? "+" : "−"}{format(entry.amount)}</span></div><p className="mt-1 break-words text-xs leading-relaxed text-muted-foreground">{entry.startDate} · {frequencies.find((row) => row.value === entry.frequency)?.label}{entry.frequency !== "once" && entry.endDate ? ` · ${entry.endDate}까지` : ""}{!forecastLunacy({ ...plan, entries: [entry] }).days.some((day) => day.entryIds.length) && " · 계획 기간에 발생 없음"}</p><div className="mt-2 flex flex-wrap gap-2"><Button type="button" size="sm" variant="outline" aria-label={`${entry.name} 수정`} disabled={disabled} onClick={() => { setDraft({ ...entry }); setError(""); setEditorVersion((value) => value + 1); }}>수정</Button><Button type="button" size="sm" variant="ghost" aria-label={`${entry.name} 삭제`} disabled={disabled} onClick={() => { onChange({ ...plan, entries: plan.entries.filter((row) => row.id !== entry.id) }); if (draft.id === entry.id) reset(); }}>삭제</Button></div></article>)}</div>}
    <p className="text-xs leading-relaxed text-muted-foreground">보상 예시는 예상치이며 자동 지급 일정이 아닙니다. 주간 보너스 수령 조건과 점검 공지는 게임에서 확인하세요. <a className="underline" href="https://limbuscompany.wiki.gg/wiki/Lunacy" target="_blank" rel="noreferrer">광기 수급 참고</a> · <a className="underline" href="https://lcna.whosmalikx.com/notices/2025-12-15-2025-dec-11th-scheduled-update-notice/" target="_blank" rel="noreferrer">과거 점검 보상 예시</a></p>
  </section>;
}
