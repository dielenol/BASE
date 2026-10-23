"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";
import { fgoSummonPlanningSchema } from "@/modules/fgo/summon-schemas";
import { fgoDateKey, type FgoPersonalSchedule, type FgoSummonPlanning } from "@/modules/fgo/summon-types";
import type { FgoCalendarData, FgoScheduleEntry } from "@/modules/fgo/calendar-types";
import type { FgoCatalog, FgoRegion } from "@/modules/fgo/types";
import { FgoEmpty, FgoError, FgoImage, FgoSelect, useFgoConfirm } from "./primitives";

export function FgoCalendarPanel({ region, planning, catalog, disabled, active = true, onChange, onAddTarget }: {
  region: FgoRegion; planning: FgoSummonPlanning; catalog: FgoCatalog | null; disabled: boolean; active?: boolean;
  onChange: (value: FgoSummonPlanning) => void; onAddTarget: (entry: FgoScheduleEntry) => void;
}) {
  const [month, setMonth] = useState(() => fgoDateKey().slice(0, 7));
  const [filter, setFilter] = useState("all");
  const [response, setResponse] = useState<FgoCalendarData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [attempt, setAttempt] = useState(0);
  const [editor, setEditor] = useState<FgoPersonalSchedule | null>(null);
  const [editError, setEditError] = useState("");
  const { ask, confirmation } = useFgoConfirm();
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    void Promise.resolve().then(() => {
      if (!controller.signal.aborted) { setLoading(true); setError(""); setNow(Date.now()); }
    });
    const clock = window.setInterval(() => setNow(Date.now()), 30_000);
    requestJson<FgoCalendarData>(`/api/v1/fgo/calendar?region=${region}&month=${month}`, { signal: controller.signal }, "서버 일정을 불러오지 못했어요. 직접 등록한 일정은 계속 편집할 수 있어요.")
      .then((value) => { if (!controller.signal.aborted) setResponse(value); })
      .catch((reason) => { if (!controller.signal.aborted) setError(getClientRequestMessage(reason, "서버 일정을 불러오지 못했어요. 직접 등록한 일정은 계속 편집할 수 있어요.")); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => { controller.abort(); window.clearInterval(clock); };
  }, [active, attempt, month, region]);
  const entries = useMemo(() => {
    const start = `${month}-01`;
    const nextMonth = shiftMonth(month, 1);
    const remote = response?.region === region && response.month === month ? response.entries : [];
    const manual: FgoScheduleEntry[] = planning.schedules.map((schedule) => ({
      id: `manual:${schedule.id}`, kind: schedule.kind, title: schedule.title,
      startAt: `${schedule.startDate}T00:00:00+09:00`, endAt: `${schedule.endDate}T23:59:59+09:00`,
      confidence: schedule.confidence, source: "manual", sourceUrl: schedule.sourceUrl,
      image: null, servantIds: [], summonType: schedule.kind === "pickup" ? "stone" : null,
    }));
    return [...remote, ...manual].filter((entry) => (filter === "all" || entry.kind === filter)
      && fgoDateKey(entry.startAt) < `${nextMonth}-01` && (!entry.endAt || fgoDateKey(entry.endAt) >= start))
      .sort((a, b) => a.startAt.localeCompare(b.startAt) || a.title.localeCompare(b.title));
  }, [filter, month, planning.schedules, region, response]);
  function edit(schedule: FgoPersonalSchedule) { setEditError(""); setEditor(schedule); }
  function applySchedule() {
    if (!editor) return;
    const schedules = planning.schedules.some((row) => row.id === editor.id)
      ? planning.schedules.map((row) => row.id === editor.id ? editor : row) : [...planning.schedules, editor];
    const parsed = fgoSummonPlanningSchema.safeParse({ ...planning, schedules });
    if (!parsed.success) {
      const issue = parsed.error.issues.find((issue) => issue.path[0] === "schedules");
      const field = issue?.path.at(-1);
      setEditError(!issue ? "다른 소환 계획의 입력 오류를 먼저 수정해 주세요." : field === "sourceUrl" ? "출처는 사용자 정보가 없는 HTTPS 링크를 입력하세요." : field === "title" ? "일정 제목을 1~160자로 입력하세요." : field === "note" ? "메모는 1,000자 이하로 입력하세요." : "시작일과 종료일을 확인하세요. 종료일은 시작일 이후여야 합니다.");
      return;
    }
    onChange(parsed.data); setEditor(null);
  }
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2"><Button variant="outline" size="icon" aria-label="일정 이전 달" onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeft /></Button><h2 className="text-lg font-semibold tabular-nums">{month.replace("-", "년 ")}월</h2><Button variant="outline" size="icon" aria-label="일정 다음 달" onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRight /></Button></div>
      <Button disabled={disabled || planning.schedules.length >= 128} onClick={() => edit({ id: crypto.randomUUID(), title: "", kind: "event", startDate: `${month}-01`, endDate: `${month}-01`, confidence: "estimated", sourceUrl: "", note: "" })}><Plus />일정 직접 등록</Button>
    </div>
    <Alert><CalendarDays /><AlertDescription>KR·JP 서버별 일정입니다. 예상 일정은 변경될 수 있으며 일본 일정에 2년을 더해 자동 추정하지 않습니다. 종료 미확인 일정은 실제 종료를 출처에서 확인하세요.</AlertDescription></Alert>
    <div className="max-w-48"><FgoSelect label="일정 종류" value={filter} onChange={setFilter} options={[{ value: "all", label: "모든 일정" }, { value: "event", label: "이벤트" }, { value: "pickup", label: "픽업" }]} /></div>
    {loading && <p role="status" className="text-sm text-muted-foreground">{region} {month} 서버 일정 불러오는 중…</p>}
    {error && <FgoError message={error} onRetry={() => setAttempt((value) => value + 1)} />}
    {response?.region === region && response.month === month && response.notice && <p className="text-xs leading-relaxed text-muted-foreground">{response.notice}</p>}
    {!entries.length ? <FgoEmpty title="이 달에 표시할 일정이 없어요" description="서버 일정이 없거나 아직 공개되지 않았을 수 있어요. 직접 일정을 등록할 수 있습니다." /> : <div className="grid gap-4 lg:grid-cols-2">{entries.map((entry) => {
      const own = entry.source === "manual" ? planning.schedules.find((row) => `manual:${row.id}` === entry.id) : undefined;
      const ended = Boolean(entry.endAt && Date.parse(entry.endAt) < now);
      const linked = planning.targets.some((target) => target.sourceId === entry.id);
      const paid = entry.summonType === "chargeStone";
      return <article key={entry.id} className="min-w-0 overflow-hidden rounded-xl border bg-card">
        {entry.image && <FgoImage src={entry.image} alt={`${entry.title} 배너`} full className="aspect-[3/1] w-full" />}
        <div className="space-y-3 p-4">
          <div className="flex flex-wrap gap-2 text-xs"><span className="rounded bg-muted px-2 py-1">{entry.kind === "event" ? "이벤트" : "픽업"}</span><span className="rounded bg-muted px-2 py-1">{own ? `직접 등록 · ${entry.confidence === "confirmed" ? "확정" : "예상"}` : entry.confidence === "estimated" ? "서버 등록 · 예상" : "서버 데이터에서 확인"}</span>{ended && <span className="px-1 py-1 text-muted-foreground">종료</span>}</div>
          <h3 className="break-words font-semibold">{entry.title}</h3>
          <p className="text-sm tabular-nums text-muted-foreground">{fgoDateKey(entry.startAt)} ~ {entry.endAt ? fgoDateKey(entry.endAt) : "종료 미확인"}</p>
          {entry.servantIds.length > 0 && <div className="flex flex-wrap gap-2">{entry.servantIds.map((id) => { const servant = catalog?.servants.find((row) => row.id === id); return servant ? <FgoImage key={id} src={servant.face} alt={servant.name} className="size-14 rounded-lg" /> : null; })}</div>}
          {own?.note && <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{own.note}</p>}
          {entry.sourceUrl && <a href={entry.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-xs underline underline-offset-4">{own ? "등록한 출처 보기" : "서버 데이터 출처 보기"}</a>}
          {paid && <p className="text-xs text-muted-foreground">유료 성정석 전용·특수 소환은 일반 소환 계산에서 지원하지 않아요.</p>}
          <div className="flex flex-wrap gap-2">
            {entry.kind === "pickup" && !paid && entry.summonType === "stone" && <Button variant="outline" size="content" disabled={disabled || (!linked && ended) || (!linked && planning.targets.length >= 64)} onClick={() => { const current = Date.now(); if (!linked && entry.endAt && Date.parse(entry.endAt) < current) { setNow(current); return; } onAddTarget(entry); }}>{linked ? "연결된 소환 목표 보기" : "소환 목표로 추가"}</Button>}
            {own && <><Button variant="ghost" disabled={disabled} onClick={() => edit({ ...own })}>일정 편집</Button><Button variant="ghost" disabled={disabled} onClick={() => ask(`“${own.title}” 일정을 삭제할까요? 연결된 소환 목표는 유지됩니다.`, () => onChange({ ...planning, schedules: planning.schedules.filter((row) => row.id !== own.id) }))}>일정 삭제</Button></>}
          </div>
        </div>
      </article>;
    })}</div>}
    <Dialog open={editor !== null} onOpenChange={(open) => { if (!open) setEditor(null); }}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl" preventOutsideDismiss><DialogHeader><DialogTitle>일정 직접 등록·편집</DialogTitle><DialogDescription>직접 등록한 확정 표시는 공식 인증이 아닙니다. 예상 여부와 출처를 함께 기록하세요.</DialogDescription></DialogHeader>{editor && <div className="space-y-4">
      <label className="grid gap-1.5 text-sm">일정 제목<Input aria-label="일정 제목" value={editor.title} maxLength={160} disabled={disabled} onChange={(event) => setEditor({ ...editor, title: event.target.value })} /></label>
      <div className="grid gap-3 sm:grid-cols-2"><label className="grid gap-1.5 text-sm">시작일<DatePicker ariaLabel="일정 시작일" value={editor.startDate} required disabled={disabled} onValueChange={(value) => setEditor({ ...editor, startDate: value })} /></label><label className="grid gap-1.5 text-sm">종료일<DatePicker ariaLabel="일정 종료일" value={editor.endDate} required disabled={disabled} onValueChange={(value) => setEditor({ ...editor, endDate: value })} /></label></div>
      <div className="grid gap-3 sm:grid-cols-2"><label className="grid gap-1.5 text-sm">종류<FgoSelect label="직접 일정 종류" value={editor.kind} disabled={disabled} onChange={(value) => setEditor({ ...editor, kind: value as FgoPersonalSchedule["kind"] })} options={[{ value: "event", label: "이벤트" }, { value: "pickup", label: "일반 성정석 픽업" }]} /></label><label className="grid gap-1.5 text-sm">확정 여부<FgoSelect label="일정 확정 여부" value={editor.confidence} disabled={disabled} onChange={(value) => setEditor({ ...editor, confidence: value as FgoPersonalSchedule["confidence"] })} options={[{ value: "estimated", label: "예상" }, { value: "confirmed", label: "확정 (직접 등록)" }]} /></label></div>
      <label className="grid gap-1.5 text-sm">출처 URL (선택)<Input aria-label="일정 출처 URL" value={editor.sourceUrl} maxLength={2000} disabled={disabled} placeholder="https://" onChange={(event) => setEditor({ ...editor, sourceUrl: event.target.value })} /></label>
      <label className="grid gap-1.5 text-sm">메모<Input aria-label="일정 메모" value={editor.note} maxLength={1000} disabled={disabled} onChange={(event) => setEditor({ ...editor, note: event.target.value })} /></label>
      {editError && <Alert variant="destructive"><AlertDescription>{editError}</AlertDescription></Alert>}
    </div>}<DialogFooter><Button variant="outline" onClick={() => setEditor(null)}>취소</Button><Button disabled={disabled} onClick={applySchedule}>일정 반영</Button></DialogFooter></DialogContent></Dialog>
    {confirmation}
  </div>;
}

function shiftMonth(month: string, delta: number) {
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + delta);
  return date.toISOString().slice(0, 7);
}
