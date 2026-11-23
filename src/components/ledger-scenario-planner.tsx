"use client";

import { ArrowLeft, Copy, Plus, RefreshCw, Save, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { PageGuideConfig } from "@/content/page-guides";
import { ClientRequestError, getClientRequestMessage, requestJson } from "@/lib/client-request";
import { buildCashflowCalendarDays } from "@/modules/ledger/cashflow";
import { formatCurrency, monthLabel, type LedgerEntry } from "@/modules/ledger/domain";
import { buildScenarioComparison, createDefaultScenarios, getScenarioEntries, isScenarioBaselineStale } from "@/modules/ledger/scenarios";
import type { ExpenseScenario, ScenarioBaseline, ScenarioOverride, ScenarioPageData, ScenarioResult, ScenarioWorkspace } from "@/modules/ledger/scenario-types";

const MAX_AMOUNT = 1_000_000_000;
const guide: PageGuideConfig = {
  summary: "같은 원장과 기초 현금으로 현재 유지와 두 절감안을 비교합니다. 가정은 실제 거래를 바꾸지 않습니다.",
  steps: [
    { title: "고정비 가정 바꾸기", description: "절감안을 선택하고 반복 고정비의 금액, 해지 여부와 적용일을 바꿔보세요. 확정된 실제 거래는 유지됩니다." },
    { title: "부족한 시점 비교", description: "월별 필요 보충액은 그 회계월의 최저 보유현금이 0원 아래로 내려가는 금액입니다. 월별 값을 합산한 금액은 아닙니다." },
    { title: "비교안 저장", description: "저장하면 기준 원장과 두 안을 함께 보관합니다. 최신 원장으로 갱신하면 모든 안을 같은 새 기준으로 다시 계산합니다." },
  ],
  note: "향후 12개월의 등록된 일정 기준입니다. 미등록 생활비·해지 위약금은 포함하지 않습니다. 저축 추가, 변동비 예산과 실행 할 일 연결은 후속 기능입니다.",
};

export function LedgerScenarioPlanner({ initialData, today }: { initialData: ScenarioPageData; today: string }) {
  const router = useRouter();
  const [data, setData] = useState(initialData);
  const [scenarios, setScenarios] = useState<ExpenseScenario[]>(() => initialData.workspace?.scenarios ?? createDefaultScenarios());
  const [selectedId, setSelectedId] = useState(() => initialData.workspace ? initialData.workspace.scenarios[0]?.id ?? "baseline" : "scenario-a");
  const [amountDrafts, setAmountDrafts] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [confirmation, setConfirmation] = useState<"refresh" | "reload" | "leave" | "copy" | null>(null);
  const [leaveDestination, setLeaveDestination] = useState("/ledger/cashflow");
  const [calendarMonth, setCalendarMonth] = useState("");
  const baseline = data.workspace?.baseline ?? data.currentBaseline;
  const entries = useMemo(() => getScenarioEntries(baseline), [baseline]);
  const results = useMemo(() => buildScenarioComparison(baseline, scenarios), [baseline, scenarios]);
  const selected = scenarios.find((scenario) => scenario.id === selectedId);
  const selectedResult = results.find((result) => result.id === selectedId) ?? results[0];
  const invalid = scenarios.some((scenario) => !scenario.name.trim() || scenario.name.trim().length > 60 || scenario.overrides.some((override) => (
    override.effectiveDate < baseline.startDate || override.effectiveDate > baseline.endDate ||
    (override.amount !== null && !isValidAmount(amountDrafts[draftKey(scenario.id, override.entryId)] ?? String(override.amount)))
  )));
  const dirty = !data.workspace || JSON.stringify(scenarios) !== JSON.stringify(data.workspace.scenarios) || invalid;
  const stale = useMemo(() => isScenarioBaselineStale(baseline, data.currentBaseline) || baseline.startDate !== today, [baseline, data.currentBaseline, today]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    const click = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
      const url = new URL(link.href);
      if (url.origin !== window.location.origin || (url.pathname === window.location.pathname && url.search === window.location.search)) return;
      event.preventDefault();
      event.stopPropagation();
      if (pending) return;
      setLeaveDestination(`${url.pathname}${url.search}${url.hash}`);
      setConfirmation("leave");
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", click, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", click, true);
    };
  }, [dirty, pending]);

  function updateScenario(id: string, update: (scenario: ExpenseScenario) => ExpenseScenario) {
    setScenarios((current) => current.map((scenario) => scenario.id === id ? update(scenario) : scenario));
    setError(null);
  }

  function changeOverride(entry: LedgerEntry, next: ScenarioOverride | null) {
    if (!selected) return;
    updateScenario(selected.id, (scenario) => ({ ...scenario, overrides: [...scenario.overrides.filter((override) => override.entryId !== entry.id), ...(next ? [next] : [])] }));
  }

  async function save(refreshBaseline = false) {
    if (pending || invalid) return;
    setPending(true);
    setError(null);
    try {
      const payload = await requestJson<ScenarioPageData & { workspace: ScenarioWorkspace }>("/api/v1/ledger/scenarios", {
        method: "PUT", headers: { "content-type": "application/json" },
        body: JSON.stringify({ expectedRevision: data.workspace?.revision ?? null, expectedRevisionToken: data.workspace?.revisionToken ?? null, expectedBaselineToken: data.currentBaselineToken, scenarios: scenarios.map((scenario) => ({ ...scenario, name: scenario.name.trim() })), refreshBaseline }),
      }, "시나리오를 저장하지 못했습니다.");
      if (!payload.workspace || !payload.currentBaseline) throw new Error("Missing scenario workspace");
      setData(payload);
      setScenarios(payload.workspace.scenarios);
      setAmountDrafts({});
      setConflict(false);
      toast.success(refreshBaseline ? "최신 원장으로 비교 기준을 갱신하고 저장했습니다." : "비교 기준과 절감안을 저장했습니다.");
    } catch (cause) {
      setError(getClientRequestMessage(cause, "시나리오를 저장하지 못했습니다."));
      setConflict(cause instanceof ClientRequestError && cause.status === 409 && !["SCENARIO_BASELINE_CONFLICT", "SCENARIO_BASELINE_CHANGED"].includes(cause.code ?? ""));
    } finally { setPending(false); }
  }

  async function reload() {
    if (pending) return;
    setPending(true);
    try {
      const next = await requestJson<ScenarioPageData>("/api/v1/ledger/scenarios");
      setData(next);
      setScenarios(next.workspace?.scenarios ?? createDefaultScenarios());
      setSelectedId(next.workspace ? next.workspace.scenarios[0]?.id ?? "baseline" : "scenario-a");
      setAmountDrafts({});
      setError(null);
      setConflict(false);
    } catch (cause) { setError(getClientRequestMessage(cause, "저장된 비교안을 불러오지 못했습니다.")); }
    finally { setPending(false); }
  }

  function addScenario(copy = false) {
    const source = copy ? selected : undefined;
    if (scenarios.length >= 2) {
      if (source) setConfirmation("copy");
      return;
    }
    const id = crypto.randomUUID();
    setScenarios((current) => [...current, { id, name: source ? `${source.name.slice(0, 55)} 복사` : `절감안 ${current.length === 0 ? "A" : "B"}`, overrides: source ? source.overrides.map((override) => ({ ...override })) : [] }]);
    setSelectedId(id);
  }

  function confirmAction() {
    const action = confirmation;
    setConfirmation(null);
    if (action === "refresh") void save(true);
    if (action === "reload") void reload();
    if (action === "leave") router.push(leaveDestination);
    if (action === "copy" && selected) {
      const target = scenarios.find((scenario) => scenario.id !== selected.id);
      if (!target) return;
      updateScenario(target.id, (scenario) => ({ ...scenario, overrides: selected.overrides.map((override) => ({ ...override })) }));
      setAmountDrafts({});
      setSelectedId(target.id);
    }
  }

  return <>
    <PageHeader eyebrow="가계 · 현금흐름" title="지출 시나리오 비교" description="고정비를 바꿔보며 현금이 부족한 시점과 12개월 차이를 확인하세요. 실제 원장에는 반영되지 않습니다." guide={guide} actions={<>
      <Button variant="outline" size="content" disabled={pending} onClick={() => { setLeaveDestination("/ledger/cashflow"); if (dirty) setConfirmation("leave"); else router.push("/ledger/cashflow"); }}><ArrowLeft />가용현금</Button>
      <Button size="content" disabled={pending || invalid || !dirty} onClick={() => void save()}><Save />{pending ? "저장 중…" : "비교안 저장"}</Button>
    </>} />

    <Card className="mb-5">
      <CardContent className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2"><p className="font-medium">공통 계산 기준</p><Badge variant={dirty ? "secondary" : "outline"}>{dirty ? "저장하지 않은 변경" : "저장됨"}</Badge></div>
          <p className="text-sm tabular-nums">{baseline.startDate} ~ {baseline.endDate} · 기초 현금 {formatCurrency(baseline.openingBalance)}</p>
          <p className="max-w-2xl text-xs leading-5 text-muted-foreground">등록된 일정 기준 · 회계월은 전월 14일~당월 13일 · 미등록 생활비와 해지 위약금은 제외됩니다. 기초 현금과 계산에서 제외할 원장 항목은 가용현금 화면에서 관리합니다.</p>
        </div>
        <Button variant="outline" size="content" disabled={pending || invalid} onClick={() => setConfirmation("refresh")}><RefreshCw />최신 원장으로 다시 비교</Button>
      </CardContent>
    </Card>
    {stale && <Alert className="mb-5"><AlertTitle>저장한 기준으로 비교 중입니다</AlertTitle><AlertDescription>기준일 또는 원장이 달라졌습니다. 최신 원장으로 다시 비교하면 모든 안의 기준을 함께 갱신합니다.</AlertDescription></Alert>}
    {error && <Alert variant="destructive" className="mb-5" role="alert"><AlertTitle>저장 상태를 확인해주세요</AlertTitle><AlertDescription>{error}{conflict && <Button variant="outline" size="content" disabled={pending} className="mt-2" onClick={() => setConfirmation("reload")}>저장된 비교안 다시 불러오기</Button>}</AlertDescription></Alert>}

    <Tabs value={selectedId} onValueChange={setSelectedId} className="mb-5">
      <TabsList aria-label="비교할 시나리오" className="w-full flex-wrap group-data-horizontal/tabs:h-auto">
        <TabsTrigger value="baseline" className="h-auto min-h-10 whitespace-normal">현재 유지</TabsTrigger>
        {scenarios.map((scenario) => <TabsTrigger key={scenario.id} value={scenario.id} className="h-auto min-h-10 min-w-0 break-all whitespace-normal">{scenario.name || "이름 없는 절감안"}</TabsTrigger>)}
      </TabsList>
    <TabsContent value={selectedId}>
    <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label="시나리오별 비교 결과" aria-live="polite">
      {results.map((result) => <Card key={result.id} data-scenario-result={result.id} className={result.id !== "baseline" && result.id !== selectedResult.id ? "hidden xl:flex" : undefined}>
        <CardHeader><CardTitle className="break-all">{result.name || "이름 없는 절감안"}</CardTitle><CardDescription>{result.id === "baseline" ? "공통 기준을 그대로 유지" : `${scenarios.find((scenario) => scenario.id === result.id)?.overrides.length ?? 0}개 고정비 가정 변경`}</CardDescription></CardHeader>
        <CardContent><dl className="space-y-4">
          <Metric label="첫 회계월 필요 보충액" amount={result.months[0]?.requiredCash ?? 0} detail={result.months[0] ? `${result.months[0].startDate} ~ ${result.months[0].endDate}` : undefined} />
          <Metric label="기간 중 최저 보유현금" amount={result.minimumCashBalance} detail={result.minimumCashDate} />
          <Metric label="12개월 예상 절감액" amount={result.expenseReduction} difference />
          <Metric label="기간 말 가용현금 차이" amount={result.availableBalanceDifference} difference />
        </dl></CardContent>
      </Card>)}
    </div>

    <Card className="mb-5">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><CardTitle>고정비 가정</CardTitle><CardDescription className="mt-2">적용일부터 미래 예정분만 바뀝니다. 이미 연결된 실제 거래, 대출과 할부는 유지합니다.</CardDescription></div><div className="flex flex-wrap gap-2">
          {selected && <Button variant="outline" size="content" disabled={pending || invalid} onClick={() => addScenario(true)}><Copy />다른 안으로 복사</Button>}
          {scenarios.length < 2 && <Button variant="outline" size="content" disabled={pending} onClick={() => addScenario()}><Plus />절감안 추가</Button>}
        </div></div>
      </CardHeader>
      <CardContent>
        {selected ? <>
          <div className="mb-5 flex flex-wrap items-end gap-3"><div className="grid min-w-0 flex-[1_1_15rem] gap-2"><Label htmlFor="scenario-name">절감안 이름</Label><Input id="scenario-name" maxLength={60} value={selected.name} disabled={pending} onChange={(event) => updateScenario(selected.id, (scenario) => ({ ...scenario, name: event.target.value }))} /></div><Button variant="destructive" size="content" disabled={pending} onClick={() => { setScenarios((current) => current.filter((scenario) => scenario.id !== selected.id)); setSelectedId("baseline"); setAmountDrafts({}); }}><Trash2 />이 절감안 삭제</Button></div>
          {entries.length === 0 ? <p className="rounded-lg bg-muted/50 p-5 text-sm text-muted-foreground">비교할 반복 고정지출이 없습니다. 고정 항목에서 반복 지출을 등록한 뒤 최신 원장으로 다시 비교하세요.</p> : <div className="divide-y">{entries.map((entry) => {
            const override = selected.overrides.find((item) => item.entryId === entry.id);
            const mode = !override ? "keep" : override.amount === null ? "cancel" : "change";
            const key = draftKey(selected.id, entry.id);
            const amountText = amountDrafts[key] ?? String(override?.amount ?? entry.amount);
            const inputId = `scenario-${selected.id}-${entry.id}`;
            return <div key={key} data-scenario-entry={entry.id} className="grid min-w-0 gap-4 py-5 first:pt-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
              <div className="min-w-0"><p className="break-words font-medium">{entry.title}</p><p className="mt-1 text-sm tabular-nums text-muted-foreground">현재 {formatCurrency(entry.amount)} / {entry.repeat === "daily" ? "매일" : "매월"}</p><p className="mt-1 break-words text-xs text-muted-foreground">{entry.account} · {entry.category}</p></div>
              <div className="grid min-w-0 items-start gap-3 sm:grid-cols-3">
                <div className="grid min-w-0 grid-cols-1 gap-2"><Label htmlFor={`${inputId}-mode`}><span className="sr-only">{entry.title} </span>변경 방식</Label><Select value={mode} disabled={pending} onValueChange={(value) => {
                  setAmountDrafts((drafts) => { const next = { ...drafts }; delete next[key]; return next; });
                  changeOverride(entry, value === "keep" ? null : { entryId: entry.id, amount: value === "cancel" ? null : entry.amount, effectiveDate: override?.effectiveDate ?? baseline.startDate });
                }}><SelectTrigger id={`${inputId}-mode`} aria-label={`${entry.title} 변경 방식`} className="min-w-0 w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="keep">현재 유지</SelectItem><SelectItem value="change">금액 변경</SelectItem><SelectItem value="cancel">해지 가정</SelectItem></SelectContent></Select></div>
                <div className="grid min-w-0 grid-cols-1 gap-2"><Label htmlFor={`${inputId}-amount`}><span className="sr-only">{entry.title} </span>가정 금액</Label><Input id={`${inputId}-amount`} aria-label={`${entry.title} 가정 금액`} type="number" min={0} max={MAX_AMOUNT} step={1} inputMode="numeric" disabled={pending || mode !== "change"} value={mode === "cancel" ? "0" : amountText} aria-invalid={mode === "change" && !isValidAmount(amountText)} onChange={(event) => {
                  const value = event.target.value;
                  setAmountDrafts((drafts) => ({ ...drafts, [key]: value }));
                  if (override && isValidAmount(value)) changeOverride(entry, { ...override, amount: Number(value) });
                }} />{mode === "change" && !isValidAmount(amountText) && <p className="text-xs text-destructive">0~10억 원의 정수를 입력하세요.</p>}</div>
                <div className="grid min-w-0 grid-cols-1 gap-2"><Label htmlFor={`${inputId}-date`}><span className="sr-only">{entry.title} </span>적용일</Label><DatePicker id={`${inputId}-date`} ariaLabel={`${entry.title} 적용일`} className="min-w-0" value={override?.effectiveDate ?? baseline.startDate} minValue={baseline.startDate} todayValue={today} disabled={pending || !override} onValueChange={(value) => override && changeOverride(entry, { ...override, effectiveDate: value })} />{override && override.effectiveDate > baseline.endDate && <p className="text-xs text-destructive">비교 기간 안의 날짜를 선택하세요.</p>}</div>
              </div>
            </div>;
          })}</div>}
        </> : <p className="text-sm leading-6 text-muted-foreground">현재 유지안은 저장한 원장을 그대로 계산합니다. 절감안을 선택해 고정비 가정을 바꿔보세요.</p>}
      </CardContent>
    </Card>

    <Card className="mb-5"><CardHeader><CardTitle>월별 필요 보충액 비교</CardTitle><CardDescription>월중 최저 보유현금이 0원 미만일 때 필요한 금액입니다. 잔액을 다음 달로 이어 계산하므로 월별 부족액을 합산하지 않습니다. 첫 달과 마지막 달은 일부 기간일 수 있습니다.{scenarios.length > 0 && <span className="mt-1 block sm:hidden">좌우로 밀어 다른 안의 금액도 확인하세요.</span>}</CardDescription></CardHeader><CardContent><Table><TableHeader><TableRow><TableHead>회계월 / 계산 기간</TableHead>{results.map((result) => <TableHead key={result.id} className="min-w-32 text-right"><span className="inline-block max-w-48 break-all whitespace-normal">{result.name || "이름 없는 절감안"}</span></TableHead>)}</TableRow></TableHeader><TableBody>{results[0].months.map((month, index) => <TableRow key={month.month}><TableCell className="whitespace-nowrap"><p className="font-medium">{monthLabel(month.month)}</p><p className="mt-1 text-xs text-muted-foreground">{month.startDate} ~ {month.endDate}</p></TableCell>{results.map((result) => <TableCell key={result.id} className="text-right tabular-nums">{formatCurrency(result.months[index]?.requiredCash ?? 0)}</TableCell>)}</TableRow>)}</TableBody></Table></CardContent></Card>
    <ScenarioCalendar result={selectedResult} baseline={baseline} today={today} month={calendarMonth} onMonthChange={setCalendarMonth} />
    </TabsContent>
    </Tabs>

    <AlertDialog open={confirmation !== null} onOpenChange={(open) => !open && setConfirmation(null)}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{confirmation === "refresh" ? "최신 원장으로 기준을 갱신할까요?" : confirmation === "copy" ? "다른 안의 가정을 바꿀까요?" : "저장하지 않은 변경을 버릴까요?"}</AlertDialogTitle><AlertDialogDescription>{confirmation === "refresh" ? "현재 편집한 안을 저장하면서 오늘부터 12개월의 원장과 기초 현금으로 다시 계산합니다. 과거 적용일은 새 기준일로 맞춥니다. 실제 원장은 바뀌지 않습니다." : confirmation === "copy" ? "다른 절감안의 이름은 유지하고, 금액·해지·적용일 가정을 선택한 안과 같게 바꿉니다. 비교안 저장 전까지는 저장 내용에 반영되지 않습니다." : "이 화면에서 편집한 내용은 사라지고 마지막으로 저장한 비교안은 유지됩니다."}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>취소</AlertDialogCancel><AlertDialogAction onClick={confirmAction}>{confirmation === "refresh" ? "갱신하고 저장" : confirmation === "copy" ? "가정 복사" : "변경 버리기"}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </>;
}

function Metric({ label, amount, detail, difference = false }: { label: string; amount: number; detail?: string; difference?: boolean }) {
  return <div data-scenario-metric={label}><dt className="text-xs leading-5 text-muted-foreground">{label}</dt><dd className={`mt-1 break-words text-xl font-semibold tabular-nums ${amount < 0 ? "text-destructive" : ""}`}>{difference && amount > 0 ? "+" : ""}{formatCurrency(amount)}</dd>{detail && <dd className="mt-1 text-xs text-muted-foreground">{detail}</dd>}</div>;
}

function ScenarioCalendar({ result, baseline, today, month, onMonthChange }: { result: ScenarioResult; baseline: ScenarioBaseline; today: string; month: string; onMonthChange: (month: string) => void }) {
  const period = result.months.find((item) => item.month === month) ?? result.months[0];
  const days = useMemo(() => {
    if (!period) return [];
    const previous = result.projection.rows.filter((row) => row.date < period.startDate).at(-1);
    return buildCashflowCalendarDays(result.projection.rows.filter((row) => row.date >= period.startDate && row.date <= period.endDate), period.startDate, period.endDate, previous?.runningCashBalance ?? baseline.openingBalance, previous?.runningCardOutstanding ?? result.projection.openingCardOutstanding, today);
  }, [baseline.openingBalance, period, result.projection, today]);
  if (!period) return null;
  return <Card><CardHeader><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><CardTitle className="break-all">{result.name || "이름 없는 절감안"} · 잔액 달력</CardTitle><CardDescription className="mt-2">보유현금은 카드 결제일에, 가용현금은 사용일부터 반영합니다. 좁은 화면에서는 좌우로 밀어 확인하세요.</CardDescription></div><div className="grid gap-2"><Label htmlFor="scenario-calendar-month">달력 회계월</Label><Select value={period.month} onValueChange={onMonthChange}><SelectTrigger id="scenario-calendar-month"><SelectValue /></SelectTrigger><SelectContent>{result.months.map((item) => <SelectItem key={item.month} value={item.month}>{monthLabel(item.month)}</SelectItem>)}</SelectContent></Select></div></div></CardHeader><CardContent><div role="region" aria-label="시나리오 잔액 달력" tabIndex={0} className="overflow-x-auto pb-2"><div className="w-max min-w-[max(49rem,100%)]"><div className="mb-2 grid grid-cols-7 text-center text-xs text-muted-foreground">{["일", "월", "화", "수", "목", "금", "토"].map((day) => <span key={day}>{day}</span>)}</div><div className="grid grid-cols-7 gap-1.5">{days.map((day) => day.isPadding ? <div key={day.key} /> : <div key={day.key} data-scenario-calendar-day className={`min-h-24 rounded-lg bg-muted/50 p-2.5 ${day.isToday ? "ring-1 ring-foreground ring-inset" : ""}`}><p className="text-xs">{day.date.slice(5).replace("-", "/")}</p><div className="mt-3 space-y-1"><p className={`flex justify-between gap-1 whitespace-nowrap text-sm tabular-nums ${day.cashBalance < 0 ? "text-destructive" : ""}`}><span className="text-[10px] text-muted-foreground">보유</span><span>{formatCurrency(day.cashBalance)}</span></p><p className="flex justify-between gap-1 whitespace-nowrap text-xs tabular-nums"><span className="text-[10px] text-muted-foreground">가용</span><span>{formatCurrency(day.availableBalance)}</span></p></div></div>)}</div></div></div></CardContent></Card>;
}

function draftKey(scenarioId: string, entryId: string) { return JSON.stringify([scenarioId, entryId]); }
function isValidAmount(value: string) { const amount = Number(value); return value.trim() !== "" && Number.isSafeInteger(amount) && amount >= 0 && amount <= MAX_AMOUNT; }
