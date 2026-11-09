"use client";

import { ChevronLeft, ChevronRight, Copy, FileDown, ImageDown, Plus, Save, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { ClientRequestError, getClientRequestMessage, requestJson } from "@/lib/client-request";
import { cn } from "@/lib/utils";
import { createDefaultReport, getReportTotals, shiftReportMonth } from "@/modules/ledger/report-domain";
import { forgetReportDraft, readReportDraft, rememberReportDraft } from "@/modules/ledger/report-drafts";
import { copyReportText, downloadReportImage, downloadReportSpreadsheet } from "@/modules/ledger/report-export";
import { REPORT_LIMITS } from "@/modules/ledger/report-schemas";
import type { MonthlyLedgerReport, MonthlyLedgerReportContent, ReportPageData } from "@/modules/ledger/report-types";

const MAX_AMOUNT = REPORT_LIMITS.maxAmount;
type Confirmation = { kind: "month"; month: string } | { kind: "leave"; destination: string } | { kind: "reload" };
const money = (amount: number) => `${amount.toLocaleString("ko-KR")}원`;
const monthName = (month: string) => `${month.slice(0, 4)}년 ${Number(month.slice(5))}월`;
function contentOf(report: MonthlyLedgerReport): MonthlyLedgerReportContent {
  const { month, periodStart, periodEnd, salary, rows, settledOn, sharedOn } = report;
  return { month, periodStart, periodEnd, salary, rows, settledOn, sharedOn };
}
function validAmount(value: string) { return /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) && Number(value) <= MAX_AMOUNT; }

export function LedgerMonthlyReports({ initialData, today, userId }: { initialData: ReportPageData; today: string; userId: string }) {
  const router = useRouter();
  const [restoredDraft] = useState(() => readReportDraft(userId));
  const [showRestoredNotice, setShowRestoredNotice] = useState(!!restoredDraft);
  const [reports, setReports] = useState(restoredDraft?.reports ?? initialData.reports);
  const [selectedMonth, setSelectedMonth] = useState(restoredDraft?.selectedMonth ?? today.slice(0, 7));
  const [draft, setDraft] = useState<MonthlyLedgerReportContent>(() => {
    if (restoredDraft) return restoredDraft.draft;
    const saved = initialData.reports.find((report) => report.month === today.slice(0, 7));
    return saved ? contentOf(saved) : createDefaultReport(today.slice(0, 7));
  });
  const [amountDrafts, setAmountDrafts] = useState<Record<string, string>>(restoredDraft?.amountDrafts ?? {});
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [statusReset, setStatusReset] = useState(restoredDraft?.statusReset ?? false);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const saved = reports.find((report) => report.month === selectedMonth);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved ? contentOf(saved) : createDefaultReport(selectedMonth)) || Object.values(amountDrafts).some((value) => !validAmount(value));
  const invalid = draft.periodEnd < draft.periodStart || draft.rows.some((row) => !row.label.trim()) || Object.values(amountDrafts).some((value) => !validAmount(value));
  const totals = getReportTotals(draft);
  const year = Number(selectedMonth.slice(0, 4));
  const years = Array.from({ length: 21 }, (_, index) => Number(today.slice(0, 4)) - 10 + index).filter((value) => value >= REPORT_LIMITS.minYear && value <= REPORT_LIMITS.maxYear);
  if (!years.includes(year)) years.push(year);
  years.sort((a, b) => a - b);

  useEffect(() => {
    if (dirty) rememberReportDraft(userId, { reports, selectedMonth, draft, amountDrafts, statusReset });
    else forgetReportDraft(userId);
  }, [userId, dirty, reports, selectedMonth, draft, amountDrafts, statusReset]);

  useEffect(() => {
    if (!dirty && !pending) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    const click = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
      const url = new URL(link.href);
      if (url.origin !== window.location.origin || (url.pathname === window.location.pathname && url.search === window.location.search)) return;
      event.preventDefault();
      event.stopPropagation();
      if (!pending) setConfirmation({ kind: "leave", destination: `${url.pathname}${url.search}${url.hash}` });
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", click, true);
    return () => { window.removeEventListener("beforeunload", warn); document.removeEventListener("click", click, true); };
  }, [dirty, pending]);

  function changeContent(update: Partial<MonthlyLedgerReportContent>) {
    if (pending) return;
    if (draft.settledOn || draft.sharedOn) setStatusReset(true);
    setDraft((current) => ({ ...current, ...update, settledOn: null, sharedOn: null }));
    setError(null);
  }

  function updateAmount(key: string, value: string, update: (amount: number) => Partial<MonthlyLedgerReportContent>) {
    setAmountDrafts((current) => ({ ...current, [key]: value }));
    changeContent(validAmount(value) ? update(Number(value)) : {});
  }

  function selectDraft(month: string, source: MonthlyLedgerReport[]) {
    const report = source.find((item) => item.month === month);
    setSelectedMonth(month);
    setDraft(report ? contentOf(report) : createDefaultReport(month));
    setAmountDrafts({});
    setStatusReset(false);
    setShowRestoredNotice(false);
    setError(null);
    setConflict(false);
  }

  async function loadMonth(month: string) {
    if (pending) return;
    if (month.slice(0, 4) === selectedMonth.slice(0, 4)) { selectDraft(month, reports); return; }
    setPending(true);
    setError(null);
    try {
      const data = await requestJson<ReportPageData>(`/api/v1/ledger/reports?year=${month.slice(0, 4)}`, undefined, "공유 장부를 불러오지 못했습니다.");
      if (!Array.isArray(data?.reports)) throw new Error("Missing reports");
      setReports(data.reports);
      selectDraft(month, data.reports);
    } catch (cause) { setError(getClientRequestMessage(cause, "공유 장부를 불러오지 못했습니다. 작성 중인 내용은 유지됩니다.")); }
    finally { setPending(false); }
  }

  function requestMonth(month: string) {
    if (pending || month === selectedMonth) return;
    if (dirty) setConfirmation({ kind: "month", month });
    else void loadMonth(month);
  }

  async function save() {
    if (pending || invalid) return;
    setPending(true);
    setError(null);
    try {
      const data = await requestJson<{ report: MonthlyLedgerReport }>("/api/v1/ledger/reports", {
        method: "PUT", headers: { "content-type": "application/json" },
        body: JSON.stringify({ report: draft, expectedRevision: saved?.revision ?? null, expectedRevisionToken: saved?.revisionToken ?? null }),
      }, "공유 장부를 저장하지 못했습니다.");
      if (!data?.report || data.report.month !== selectedMonth) throw new Error("Missing report");
      forgetReportDraft(userId, draft);
      setReports((current) => [...current.filter((report) => report.month !== selectedMonth), data.report]);
      setDraft(contentOf(data.report));
      setAmountDrafts({});
      setConflict(false);
      setStatusReset(false);
      setShowRestoredNotice(false);
      toast.success("월별 공유 장부를 저장했습니다.");
    } catch (cause) {
      setConflict(cause instanceof ClientRequestError && cause.status === 409);
      setError(cause instanceof ClientRequestError && cause.status === 409 ? "다른 화면에서 이 달의 장부가 변경되었습니다. 작성 내용은 유지됩니다. 저장된 장부를 다시 불러온 뒤 수정해주세요." : getClientRequestMessage(cause, "공유 장부를 저장하지 못했습니다."));
    } finally { setPending(false); }
  }

  async function reload() {
    if (pending) return;
    setPending(true);
    try {
      const data = await requestJson<ReportPageData>(`/api/v1/ledger/reports?year=${year}`, undefined, "저장된 공유 장부를 불러오지 못했습니다.");
      if (!Array.isArray(data?.reports)) throw new Error("Missing reports");
      setReports(data.reports);
      selectDraft(selectedMonth, data.reports);
    } catch (cause) { setError(getClientRequestMessage(cause, "저장된 공유 장부를 불러오지 못했습니다. 작성 중인 내용은 유지됩니다.")); }
    finally { setPending(false); }
  }

  async function exportReport(kind: "image" | "spreadsheet" | "text") {
    if (pending || invalid) return;
    setPending(true);
    try {
      if (kind === "image") await downloadReportImage(draft);
      if (kind === "spreadsheet") await downloadReportSpreadsheet(draft);
      if (kind === "text") await copyReportText(draft);
      toast.success(kind === "text" ? "공유할 내용을 복사했습니다." : "공유 장부를 다운로드했습니다.");
    } catch (cause) { toast.error(cause instanceof Error ? cause.message : "내보내지 못했습니다. 다시 시도해주세요."); }
    finally { setPending(false); }
  }

  function confirmAction() {
    const action = confirmation;
    setConfirmation(null);
    if (action?.kind === "month") void loadMonth(action.month);
    if (action?.kind === "reload") void reload();
    if (action?.kind === "leave") { forgetReportDraft(userId); router.push(action.destination); }
  }

  return <>
    <PageHeader eyebrow="가계 · 공유" title="월별 공유 장부" description="함께 확인할 월별 장부를 직접 작성하고, 정산과 공유한 날짜를 기록하세요." actions={<Button size="content" disabled={pending || invalid || (!!saved && !dirty)} onClick={() => void save()}><Save />{pending ? "처리 중…" : "장부 저장"}</Button>} />
    <Card className="mb-5">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3"><div><CardTitle>월별 진행 현황</CardTitle><CardDescription className="mt-2">미작성 · 작성 중 · 정산 완료 · 공유 완료를 한눈에 확인합니다.</CardDescription></div><div className="flex min-w-0 items-center gap-2">
          <Button variant="outline" size="icon" aria-label="이전 연도" disabled={pending || year <= 1900} onClick={() => requestMonth(`${year - 1}-${selectedMonth.slice(5)}`)}><ChevronLeft /></Button>
          <Select value={String(year)} disabled={pending} onValueChange={(value) => requestMonth(`${value}-${selectedMonth.slice(5)}`)}><SelectTrigger aria-label="공유 장부 연도" className="w-28"><SelectValue /></SelectTrigger><SelectContent>{years.map((value) => <SelectItem key={value} value={String(value)}>{value}년</SelectItem>)}</SelectContent></Select>
          <Button variant="outline" size="icon" aria-label="다음 연도" disabled={pending || year >= 9998} onClick={() => requestMonth(`${year + 1}-${selectedMonth.slice(5)}`)}><ChevronRight /></Button>
        </div></div>
      </CardHeader>
      <CardContent><div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6" aria-label={`${year}년 월별 공유 현황`}>
        {Array.from({ length: 12 }, (_, index) => {
          const month = `${year}-${String(index + 1).padStart(2, "0")}`;
          const selected = month === selectedMonth;
          const persisted = reports.find((item) => item.month === month);
          const report = selected && (persisted || dirty) ? draft : persisted;
          const status = report?.sharedOn ? "공유 완료" : report?.settledOn ? "정산 완료" : report || (selected && dirty) ? "작성 중" : "미작성";
          return <Button key={month} variant="outline" size="content" disabled={pending} aria-pressed={selected} aria-label={`${index + 1}월 ${status}`} onClick={() => requestMonth(month)} className={cn("min-w-0 flex-col items-start gap-2 p-3 text-left", selected && "border-primary ring-1 ring-primary", report?.sharedOn ? "bg-emerald-50 dark:bg-emerald-950/30" : report?.settledOn ? "bg-blue-50 dark:bg-blue-950/30" : report || (selected && dirty) ? "bg-amber-50 dark:bg-amber-950/30" : "border-dashed text-muted-foreground")}>
            <span className="font-semibold">{index + 1}월</span><span className="text-xs">{status}{selected && dirty ? " · 미저장" : ""}</span>
            <span className="w-full text-[11px] font-normal leading-5 tabular-nums">정산 {report?.settledOn ?? "—"}<br />공유 {report?.sharedOn ?? "—"}</span>
          </Button>;
        })}
      </div></CardContent>
    </Card>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-semibold">{monthName(selectedMonth)} 장부</h2><Badge variant={dirty ? "secondary" : "outline"}>{dirty ? "저장하지 않은 변경" : saved ? "저장됨" : "새 장부"}</Badge></div><div className="flex flex-wrap gap-2"><Button size="content" variant="outline" disabled={pending || selectedMonth === "1900-01"} onClick={() => requestMonth(shiftReportMonth(selectedMonth, -1))}><ChevronLeft />이전 달</Button><Button size="content" variant="outline" disabled={pending} onClick={() => requestMonth(today.slice(0, 7))}>이번 달</Button><Button size="content" variant="outline" disabled={pending || selectedMonth === "9998-12"} onClick={() => requestMonth(shiftReportMonth(selectedMonth, 1))}>다음 달<ChevronRight /></Button></div></div>
    {error && <Alert variant="destructive" role="alert" className="mb-5"><AlertTitle>장부를 확인해주세요</AlertTitle><AlertDescription>{error}{conflict && <Button variant="outline" size="content" disabled={pending} className="mt-2" onClick={() => setConfirmation({ kind: "reload" })}>저장된 장부 다시 불러오기</Button>}</AlertDescription></Alert>}
    {showRestoredNotice && dirty && <Alert role="status" className="mb-5"><AlertTitle>작성 중이던 내용을 복원했습니다</AlertTitle><AlertDescription>페이지를 이동하기 전의 미저장 내용입니다. 확인한 뒤 장부를 저장해주세요.</AlertDescription></Alert>}
    <Tabs defaultValue="edit">
      <TabsList aria-label="공유 장부 보기" className="mb-3 w-full group-data-horizontal/tabs:h-auto"><TabsTrigger value="edit" className="min-h-10 whitespace-normal">장부 작성</TabsTrigger><TabsTrigger value="preview" className="min-h-10 whitespace-normal">공유 미리보기</TabsTrigger></TabsList>
      <TabsContent value="edit" className="space-y-5">
        <Alert role="note"><AlertTitle>공유용으로 따로 작성하는 장부입니다</AlertTitle><AlertDescription>실제 가계부 거래를 가져오거나 변경하지 않습니다. 금액은 모두 0원부터 직접 입력하며, 아래 완료 표시는 공유 내용에 포함되지 않습니다.</AlertDescription></Alert>
        <Card><CardHeader><CardTitle>기간과 급여</CardTitle><CardDescription>기본 기간은 선택한 달 14일부터 다음 달 13일까지입니다.</CardDescription></CardHeader><CardContent className="grid min-w-0 gap-4 sm:grid-cols-3">
          <div className="grid min-w-0 gap-2"><Label htmlFor="report-period-start">시작일</Label><DatePicker id="report-period-start" ariaLabel="장부 시작일" value={draft.periodStart} todayValue={today} required disabled={pending} onValueChange={(periodStart) => changeContent({ periodStart })} /></div>
          <div className="grid min-w-0 gap-2"><Label htmlFor="report-period-end">종료일</Label><DatePicker id="report-period-end" ariaLabel="장부 종료일" value={draft.periodEnd} todayValue={today} required disabled={pending} onValueChange={(periodEnd) => changeContent({ periodEnd })} /></div>
          <div className="grid min-w-0 gap-2"><Label htmlFor="report-salary">급여 (원)</Label><Input id="report-salary" type="number" min={0} max={MAX_AMOUNT} step={1} value={amountDrafts.salary ?? draft.salary} disabled={pending} aria-invalid={!validAmount(amountDrafts.salary ?? String(draft.salary))} onChange={(event) => updateAmount("salary", event.target.value, (salary) => ({ salary }))} /></div>
          {draft.periodEnd < draft.periodStart && <p className="text-sm text-destructive sm:col-span-3" role="alert">종료일은 시작일 이후로 선택해주세요.</p>}
        </CardContent></Card>
        <Card><CardHeader><div className="flex flex-wrap items-center justify-between gap-3"><div><CardTitle>지출 내역</CardTitle><CardDescription className="mt-2">항목과 금액, 상세내역을 자유롭게 수정하세요.</CardDescription></div><Button size="content" variant="outline" disabled={pending || draft.rows.length >= REPORT_LIMITS.maxRows} onClick={() => changeContent({ rows: [...draft.rows, { id: crypto.randomUUID(), label: "추가 항목", amount: 0, details: "" }] })}><Plus />항목 추가</Button></div></CardHeader><CardContent>
          <div className="space-y-4">{draft.rows.map((row, index) => <div key={row.id} data-report-row={row.id} className="grid min-w-0 gap-3 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,2fr)_auto] sm:items-start">
            <div className="grid min-w-0 gap-2"><Label htmlFor={`report-label-${row.id}`}>{index + 1}. 항목</Label><Input id={`report-label-${row.id}`} aria-label={`${index + 1}번 항목`} maxLength={REPORT_LIMITS.maxLabelLength} value={row.label} disabled={pending} aria-invalid={!row.label.trim()} onChange={(event) => changeContent({ rows: draft.rows.map((item) => item.id === row.id ? { ...item, label: event.target.value } : item) })} /></div>
            <div className="grid min-w-0 gap-2"><Label htmlFor={`report-amount-${row.id}`}>금액 (원)</Label><Input id={`report-amount-${row.id}`} aria-label={`${index + 1}번 금액`} type="number" min={0} max={MAX_AMOUNT} step={1} value={amountDrafts[row.id] ?? row.amount} disabled={pending} aria-invalid={!validAmount(amountDrafts[row.id] ?? String(row.amount))} onChange={(event) => updateAmount(row.id, event.target.value, (amount) => ({ rows: draft.rows.map((item) => item.id === row.id ? { ...item, amount } : item) }))} /></div>
            <div className="grid min-w-0 gap-2"><Label htmlFor={`report-details-${row.id}`}>상세내역</Label><Textarea id={`report-details-${row.id}`} aria-label={`${index + 1}번 상세내역`} maxLength={REPORT_LIMITS.maxDetailsLength} rows={2} className="min-h-11" value={row.details} disabled={pending} onChange={(event) => changeContent({ rows: draft.rows.map((item) => item.id === row.id ? { ...item, details: event.target.value } : item) })} /></div>
            <Button variant="ghost" size="content" aria-label={`${index + 1}번 항목 삭제`} disabled={pending || draft.rows.length <= 1} className="justify-self-end sm:mt-6" onClick={() => { changeContent({ rows: draft.rows.filter((item) => item.id !== row.id) }); setAmountDrafts((current) => { const next = { ...current }; delete next[row.id]; return next; }); }}><Trash2 /><span className="sm:sr-only">삭제</span></Button>
          </div>)}</div>
          <div className="mt-5 grid gap-3 rounded-lg bg-muted/50 p-4 sm:grid-cols-2"><div><p className="text-sm text-muted-foreground">총 지출</p><p className="mt-1 break-all text-xl font-semibold tabular-nums">{money(totals.expense)}</p></div><div><p className="text-sm text-muted-foreground">잔액 · 급여 − 지출</p><p className={cn("mt-1 break-all text-xl font-semibold tabular-nums", totals.balance < 0 && "text-destructive")}>{money(totals.balance)}</p></div></div>
          {invalid && <p className="mt-3 text-sm text-destructive" role="alert">항목 이름과 0~2,147,483,647원의 정수 금액, 장부 기간을 확인해주세요.</p>}
        </CardContent></Card>
        <Card><CardHeader><CardTitle>정산과 공유 기록</CardTitle><CardDescription>내보내기로 공유 완료가 자동 체크되지 않습니다. 실제로 마친 날짜를 직접 기록하고 저장하세요.</CardDescription></CardHeader><CardContent className="space-y-4">
          {statusReset && <Alert role="status"><AlertTitle>완료 표시를 다시 확인해주세요</AlertTitle><AlertDescription>장부 내용이 바뀌어 정산·공유 완료 표시를 해제했습니다. 확인한 뒤 다시 체크할 수 있습니다.</AlertDescription></Alert>}
          <div className="grid gap-4 sm:grid-cols-2">{([{ key: "settledOn", label: "정산 완료", dateLabel: "정산일" }, { key: "sharedOn", label: "공유 완료", dateLabel: "공유일" }] as const).map(({ key, label, dateLabel }) => <div key={key} className="grid min-w-0 gap-3 rounded-lg border p-4"><div className="flex items-center gap-3"><Checkbox id={`report-${key}`} checked={!!draft[key]} disabled={pending} onCheckedChange={(checked) => setDraft((current) => ({ ...current, [key]: checked === true ? today : null }))} /><Label htmlFor={`report-${key}`}>{label}</Label></div><div className="grid gap-2"><Label htmlFor={`report-${key}-date`}>{dateLabel}</Label><DatePicker id={`report-${key}-date`} ariaLabel={dateLabel} value={draft[key]} required todayValue={today} disabled={pending || !draft[key]} onValueChange={(value) => setDraft((current) => ({ ...current, [key]: value || null }))} /></div></div>)}</div>
        </CardContent></Card>
        <div className="flex justify-start"><Button size="content" disabled={pending || invalid || (!!saved && !dirty)} onClick={() => void save()}><Save />{pending ? "처리 중…" : "작성 내용 저장"}</Button></div>
      </TabsContent>
      <TabsContent value="preview" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-muted-foreground">현재 입력한 내용으로 내보냅니다.{dirty ? " 아직 저장하지 않은 변경이 포함됩니다." : ""} 정산·공유 표시는 포함되지 않습니다.</p><div className="flex flex-wrap gap-2"><Button variant="outline" size="content" disabled={pending || invalid} onClick={() => void exportReport("image")}><ImageDown />PNG 저장</Button><Button variant="outline" size="content" disabled={pending || invalid} onClick={() => void exportReport("spreadsheet")}><FileDown />Excel 저장</Button><Button variant="outline" size="content" disabled={pending || invalid} onClick={() => void exportReport("text")}><Copy />텍스트 복사</Button></div></div>
        <div className="min-w-0 overflow-hidden rounded-xl border bg-white text-black" data-report-preview>
          <div className="bg-yellow-200 px-4 py-5 text-center"><h3 className="text-xl font-bold">{monthName(draft.month)} 가계부</h3><p className="mt-1 text-sm tabular-nums">{draft.periodStart} ~ {draft.periodEnd}</p></div>
          <Table className="min-w-[520px] table-fixed text-black"><colgroup><col className="w-[28%]" /><col className="w-[24%]" /><col className="w-[48%]" /></colgroup><TableHeader className="bg-yellow-100"><TableRow><TableHead className="border-r text-black">항목</TableHead><TableHead className="border-r text-right text-black">금액</TableHead><TableHead className="text-black">상세내역</TableHead></TableRow></TableHeader><TableBody>
            <TableRow className="bg-yellow-50"><TableCell className="border-r font-semibold">급여</TableCell><TableCell className="border-r text-right break-all whitespace-normal tabular-nums">{money(draft.salary)}</TableCell><TableCell /></TableRow>
            {draft.rows.map((row) => <TableRow key={row.id}><TableCell className="border-r break-words whitespace-normal">{row.label}</TableCell><TableCell className="border-r text-right break-all whitespace-normal tabular-nums">{money(row.amount)}</TableCell><TableCell className="break-words whitespace-pre-wrap">{row.details}</TableCell></TableRow>)}
            <TableRow className="bg-yellow-50 font-semibold"><TableCell className="border-r">총 지출</TableCell><TableCell className="border-r text-right break-all whitespace-normal tabular-nums">{money(totals.expense)}</TableCell><TableCell /></TableRow><TableRow className="bg-yellow-100 font-bold"><TableCell className="border-r">잔액</TableCell><TableCell className="border-r text-right break-all whitespace-normal tabular-nums">{money(totals.balance)}</TableCell><TableCell /></TableRow>
          </TableBody></Table>
        </div><p className="text-xs text-muted-foreground sm:hidden">표를 좌우로 밀어 상세내역을 확인할 수 있습니다.</p>
      </TabsContent>
    </Tabs>
    <AlertDialog open={confirmation !== null} onOpenChange={(open) => { if (!open) setConfirmation(null); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{confirmation?.kind === "reload" ? "저장된 장부를 다시 불러올까요?" : "저장하지 않은 변경을 버릴까요?"}</AlertDialogTitle><AlertDialogDescription>현재 작성한 변경은 사라집니다. 내용을 유지하려면 취소한 뒤 장부를 저장해주세요.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>취소</AlertDialogCancel><AlertDialogAction onClick={confirmAction}>변경 버리기</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </>;
}
