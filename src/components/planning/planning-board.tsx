"use client";
import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { ClientRequestError, getClientRequestMessage, requestJson } from "@/lib/client-request";
import type { CalendarHealth } from "@/modules/calendar/health";
import type { PlanningApplication, PlanningMode, PlanningPreview, PlanningSkipped } from "@/modules/planning/types";
const reasonLabels: Record<PlanningSkipped["reason"], string> = { duration_required: "예상 시간을 먼저 입력하세요.", already_scheduled: "이미 미래 시간 블록이 있습니다.", hierarchy_overlap: "같은 작업 가지의 상위·하위 작업이 이미 배치되었습니다.", no_space: "마감일과 가용 시간을 만족하는 공간이 없습니다.", future_occurrence: "선택 기간 이후의 반복 회차입니다." };
export function PlanningBoard({ health }: { health: CalendarHealth }) {
  const router = useRouter();
  const [mode, setMode] = useState<PlanningMode>("current");
  const [preview, setPreview] = useState<PlanningPreview | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [pending, startTransition] = useTransition();
  const [applied, setApplied] = useState<PlanningApplication | null>(null);
  const requestRef = useRef<{ selection: string; id: string } | null>(null);
  function refreshPreview() {
    startTransition(async () => {
      try {
        const payload = await requestJson<{ preview: PlanningPreview }>("/api/v1/planning/preview", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mode }) });
        setPreview(payload.preview); setSelected(payload.preview.proposals.map((proposal) => proposal.taskId)); setApplied(null); requestRef.current = null;
      } catch (error) { toast.error(getClientRequestMessage(error)); }
    });
  }
  function apply() {
    if (!preview || !selected.length) return;
    const selection = JSON.stringify([...selected].sort());
    if (requestRef.current?.selection !== selection) requestRef.current = { selection, id: crypto.randomUUID() };
    const requestId = requestRef.current.id;
    startTransition(async () => {
      try {
        const payload = await requestJson<{ application: PlanningApplication }>("/api/v1/planning/apply", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: preview.token, taskIds: selected, requestId }) });
        setApplied(payload.application); setPreview(null); setSelected([]); toast.success("선택한 작업을 배치하고 캘린더 동기화를 예약했습니다."); router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error));
        if (error instanceof ClientRequestError && ["PLANNING_PREVIEW_STALE", "PLANNING_PREVIEW_EXPIRED", "PLANNING_CALENDAR_UNAVAILABLE"].includes(error.code ?? "")) { setPreview(null); setSelected([]); requestRef.current = null; }
      }
    });
  }
  return <div className="space-y-5">
    <Card><CardHeader><CardTitle className="text-base">한 주의 빈 시간에 작업 배치</CardTitle></CardHeader><CardContent className="space-y-4">
      <p className="text-sm text-muted-foreground">마감일이 빠른 작업부터, 우선순위와 생성 순서에 따라 제안합니다. 예상 시간이 있는 진행 중 작업을 하루의 빈 공간에 통째로 배치합니다.</p>
      <div className="flex flex-wrap items-end gap-3"><div className="min-w-40 space-y-2"><Label htmlFor="planning-period">배치 기간</Label><SearchableSelect id="planning-period" value={mode} onValueChange={(value) => { setMode(value as PlanningMode); setPreview(null); setSelected([]); }} disabled={pending} options={[{ value: "current", label: "이번 주 남은 시간" }, { value: "next", label: "다음 주" }]} /></div><Button disabled={pending || !health.canScheduleTasks || !health.canReadEvents} onClick={refreshPreview}>{pending ? "처리 중…" : "배치 미리보기"}</Button><Button asChild variant="outline"><Link href="/settings">시간·캘린더 설정</Link></Button></div>
      {!health.canScheduleTasks || !health.canReadEvents ? <p role="status" className="text-sm text-muted-foreground">{health.message}</p> : null}
      {applied && <p role="status" className="text-sm">시간 블록 {applied.timeBlockIds.length}개를 만들었습니다. Google Calendar 반영은 대기열에서 처리합니다. <Link href="/calendar" className="underline">일정 확인</Link></p>}
    </CardContent></Card>
    {preview && <>
      <Card><CardHeader><CardTitle className="text-base">{preview.period.start} ~ {preview.period.end} 배치 제안</CardTitle><p className="text-xs text-muted-foreground">{preview.timeZone} · 미리보기는 10분 동안 유효합니다. 선택한 제안만 적용합니다.</p></CardHeader><CardContent className="space-y-4">
        {preview.proposals.length ? <div className="divide-y">{preview.proposals.map((proposal) => <div key={proposal.taskId} className="flex items-start gap-3 py-3"><Checkbox id={`planning-${proposal.taskId}`} checked={selected.includes(proposal.taskId)} disabled={pending} onCheckedChange={(checked) => setSelected((ids) => checked ? [...ids, proposal.taskId] : ids.filter((id) => id !== proposal.taskId))} /><div className="min-w-0 space-y-1"><Label htmlFor={`planning-${proposal.taskId}`} className="break-words">{proposal.title}</Label><p className="text-xs text-muted-foreground">{proposal.day} · {new Intl.DateTimeFormat("ko-KR", { timeZone: preview.timeZone, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(proposal.startsAt))} ~ {new Intl.DateTimeFormat("ko-KR", { timeZone: preview.timeZone, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(proposal.endsAt))} · {proposal.durationMinutes}분{proposal.dueOn ? ` · 마감 ${proposal.dueOn}` : ""}</p><Link href={`/tasks?taskId=${proposal.taskId}`} className="text-xs underline">작업 원본</Link></div></div>)}</div> : <p className="text-sm text-muted-foreground">현재 조건으로 배치할 작업이 없습니다. 예상 시간과 마감일, 일정의 빈 공간을 확인하세요.</p>}
        <div className="flex flex-wrap items-center gap-3"><Button disabled={pending || selected.length === 0} onClick={apply}>선택한 {selected.length}개 배치 적용</Button><span className="text-xs text-muted-foreground">계획일과 시간 블록을 함께 저장합니다.</span></div>
      </CardContent></Card>
      {preview.skipped.length > 0 && <Card><CardHeader><CardTitle className="text-base">배치하지 않은 작업</CardTitle></CardHeader><CardContent className="space-y-4">{preview.skipped.map((task) => <div key={task.taskId} className="space-y-2 border-b pb-3 last:border-0"><Link href={`/tasks?taskId=${task.taskId}`} className="break-words text-sm underline">{task.title}</Link><p className="text-xs text-muted-foreground">{reasonLabels[task.reason]}</p>{task.reason === "duration_required" && <DurationEditor taskId={task.taskId} disabled={pending} onSaved={() => { setPreview(null); toast.success("예상 시간을 저장했습니다. 미리보기를 다시 만들어주세요."); router.refresh(); }} />}</div>)}</CardContent></Card>}
    </>}
  </div>;
}
function DurationEditor({ taskId, disabled, onSaved }: { taskId: string; disabled: boolean; onSaved: () => void }) {
  const [minutes, setMinutes] = useState(30);
  const [pending, startTransition] = useTransition();
  return <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); startTransition(async () => { try { await requestJson(`/api/v1/tasks/${taskId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ durationMinutes: minutes }) }); onSaved(); } catch (error) { toast.error(getClientRequestMessage(error)); } }); }}><div className="space-y-1"><Label htmlFor={`duration-${taskId}`}>예상 시간 (분)</Label><Input id={`duration-${taskId}`} className="w-28" type="number" min={5} max={1440} step={1} value={minutes} onChange={(event) => setMinutes(Number(event.target.value))} disabled={pending || disabled} required /></div><Button size="sm" variant="outline" disabled={pending || disabled}>예상 시간 저장</Button></form>;
}
