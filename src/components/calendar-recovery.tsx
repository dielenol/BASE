"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { DatePicker } from "@/components/ui/date-picker";
import { TimePicker } from "@/components/ui/time-picker";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { ClientRequestError, getClientRequestMessage, requestJson } from "@/lib/client-request";
import { intentPayloadSchema } from "@/modules/calendar/intent-schema";
import { calendarRecoveryDraft, calendarRecoveryPayload } from "@/modules/calendar/recovery-domain";
import type { CalendarEventInput, GoogleCalendarEvent } from "@/modules/calendar/types";
import type { listCalendarRecovery } from "@/modules/calendar/mutations";

type Recovery = Awaited<ReturnType<typeof listCalendarRecovery>>;
type Inspection = { id: string; updatedAt: string; payload: Record<string, unknown>; operation?: string; localDeleted?: boolean; remote: GoogleCalendarEvent | null; remoteEtag: string | null };
type Decision = { action: "cancel" | "reapply" | "edit" | "remote" | "recreate" | "delete"; payload?: CalendarEventInput };
const operationLabels: Record<string, string> = { create_event: "새 일정", update_event: "일정 수정", delete_event: "일정 삭제" };
const statusLabels: Record<string, string> = { pending: "전송 대기", processing: "처리 중", failed: "실패", conflict: "변경 충돌", paused: "복구 대기" };
const decisionLabels: Record<Decision["action"], string> = { cancel: "로컬 변경 취소", reapply: "로컬 변경 다시 적용", edit: "수정한 내용 적용", remote: "원격 내용 채택", recreate: "로컬 내용으로 새 일정 생성", delete: "원격 일정 삭제" };

export function CalendarRecovery({ initialRecovery, timeZone }: { initialRecovery: Recovery; timeZone: string }) {
  const [selection, setSelection] = useState<{ id: string; kind: "intent" | "orphan"; title: string }>();
  const router = useRouter();
  return <Card>
    <CardHeader><CardTitle>캘린더 변경 복구</CardTitle><CardDescription>적용할 로컬 내용과 현재 Google Calendar 내용을 비교합니다.</CardDescription></CardHeader>
    <CardContent className="space-y-4">
      {initialRecovery.intents.length === 0 && initialRecovery.orphans.length === 0 && <p className="text-sm text-muted-foreground">복구가 필요한 일정 변경이 없습니다.</p>}
      {initialRecovery.intents.map((intent) => <div key={intent.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"><div className="min-w-0"><p className="break-words text-sm font-medium">{intent.title}</p><div className="mt-1 flex flex-wrap gap-2"><Badge variant="outline">{operationLabels[intent.operation] ?? "일정 변경"}</Badge><Badge variant={intent.status === "conflict" || intent.status === "failed" ? "destructive" : "secondary"}>{statusLabels[intent.status] ?? "확인 필요"}</Badge></div></div><Button size="sm" variant="outline" onClick={() => setSelection({ id: intent.id, kind: "intent", title: intent.title })}>내용 비교</Button></div>)}
      {initialRecovery.orphans.map((event) => <div key={event.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"><div className="min-w-0"><p className="break-words text-sm font-medium">{event.title}</p><p className="text-xs text-muted-foreground">원격 상태 확인 필요</p></div><Button size="sm" variant="outline" onClick={() => setSelection({ id: event.id, kind: "orphan", title: event.title })}>내용 비교</Button></div>)}
      {selection && <RecoveryInspector key={`${selection.kind}:${selection.id}`} {...selection} timeZone={timeZone} onClose={() => setSelection(undefined)} onResolved={() => { setSelection(undefined); router.refresh(); }} />}
      {(initialRecovery.intents.length > 0 || initialRecovery.orphans.length > 0) && <Button size="sm" variant="ghost" onClick={() => router.refresh()}>처리 상태 새로고침</Button>}
    </CardContent>
  </Card>;
}

function RecoveryInspector({ id, kind, title, timeZone, onClose, onResolved }: { id: string; kind: "intent" | "orphan"; title: string; timeZone: string; onClose: () => void; onResolved: () => void }) {
  const [inspection, setInspection] = useState<Inspection>();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [stale, setStale] = useState(false);
  const [editing, setEditing] = useState(false);
  const [decision, setDecision] = useState<Decision>();
  const requestRef = useRef<AbortController | null>(null);
  const inFlight = useRef(false);
  const endpoint = kind === "intent" ? `/api/v1/calendar/mutations/${id}` : `/api/v1/calendar/recovery/${id}`;
  useEffect(() => {
    const controller = new AbortController(); requestRef.current = controller;
    void requestJson<Inspection>(endpoint, { signal: controller.signal, cache: "no-store" })
      .then((result) => { if (!controller.signal.aborted) setInspection(result); })
      .catch((failure) => { if (!controller.signal.aborted) setError(getClientRequestMessage(failure, "비교 내용을 불러오지 못했습니다.")); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => requestRef.current?.abort();
  }, [endpoint]);
  async function inspect() {
    requestRef.current?.abort();
    const controller = new AbortController(); requestRef.current = controller;
    setLoading(true); setError(undefined);
    try {
      const result = await requestJson<Inspection>(endpoint, { signal: controller.signal, cache: "no-store" });
      if (!controller.signal.aborted) { setInspection(result); setStale(false); setEditing(false); }
    } catch (failure) { if (!controller.signal.aborted) setError(getClientRequestMessage(failure, "비교 내용을 불러오지 못했습니다.")); }
    finally { if (!controller.signal.aborted) setLoading(false); }
  }
  async function resolve() {
    if (!inspection || !decision || inFlight.current || stale) return;
    inFlight.current = true; setPending(true); setError(undefined);
    try {
      const result = await requestJson<{ resolved: boolean; queued: boolean }>(endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...decision, expectedUpdatedAt: inspection.updatedAt, remoteEtag: inspection.remoteEtag }) });
      toast.success(result.queued ? "일정 변경을 전송 대기열에 저장했습니다." : "일정 복구를 완료했습니다.");
      onResolved();
    } catch (failure) {
      setError(getClientRequestMessage(failure, "일정 복구를 완료하지 못했습니다."));
      if (failure instanceof ClientRequestError && failure.status === 409) { setStale(true); setEditing(false); }
      setDecision(undefined);
    } finally { inFlight.current = false; setPending(false); }
  }
  const local = inspection ? intentPayloadSchema.safeParse(inspection.payload) : undefined;
  const editable = kind === "intent" && inspection?.operation !== "delete_event" && local?.success;
  const disabled = pending || loading || stale || !inspection;
  const remoteExists = inspection?.remote && inspection.remote.status !== "cancelled";
  return <section aria-label={`${title} 변경 비교`} className="space-y-4 rounded-xl border bg-muted/20 p-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-medium">{title} 변경 비교</h3><Button variant="ghost" size="sm" onClick={onClose} disabled={pending}>닫기</Button></div>
    <Button variant="outline" disabled={loading || pending} onClick={inspect}>{loading ? "원격 상태 불러오는 중…" : inspection ? "최신 원격 상태 다시 확인" : "최신 원격 상태 확인"}</Button>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {stale && <p role="status" className="text-sm">처리 중이거나 비교 후 내용이 변경됐습니다. 최신 원격 상태를 다시 확인하세요.</p>}
    {inspection && <>
      {inspection.localDeleted && <p role="status" className="text-sm">이전 백업에서 삭제 상태로 보관된 일정입니다. 당시 요청의 성공 여부를 알 수 없어 자동 삭제하지 않습니다. 현재 원격 상태를 확인하고 유지하거나 삭제하세요.</p>}
      <div className="grid gap-3 md:grid-cols-2"><EventComparison label="로컬 변경" payload={inspection.payload} deleted={inspection.operation === "delete_event"} timeZone={timeZone} /><EventComparison label="현재 Google Calendar" remote={inspection.remote} timeZone={timeZone} /></div>
      <div className="flex flex-wrap gap-2">
        {kind === "intent" ? <><Button variant="outline" disabled={disabled} onClick={() => setDecision({ action: "cancel" })}>로컬 변경 취소</Button><Button disabled={disabled} onClick={() => setDecision({ action: "reapply" })}>로컬 변경 다시 적용</Button>{editable && <Button variant="outline" disabled={disabled} onClick={() => setEditing((value) => !value)}>내용 수정</Button>}</> : <><Button variant="outline" disabled={disabled} onClick={() => setDecision({ action: "remote" })}>원격 내용 채택</Button>{inspection.localDeleted ? <Button variant="destructive" disabled={disabled} onClick={() => setDecision({ action: "delete" })}>원격 일정 삭제</Button> : <Button disabled={disabled || Boolean(remoteExists)} onClick={() => setDecision({ action: "recreate" })}>로컬 내용으로 새 일정 생성</Button>}</>}
      </div>
      {editing && local?.success && <RecoveryEdit key={`${inspection.updatedAt}:${inspection.remoteEtag}`} initialValue={local.data} timeZone={timeZone} disabled={disabled} onApply={(payload) => setDecision({ action: "edit", payload })} />}
    </>}
    <AlertDialog open={!!decision} onOpenChange={(open) => { if (!open && !pending) setDecision(undefined); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{decision ? decisionLabels[decision.action] : "일정 복구"}할까요?</AlertDialogTitle><AlertDialogDescription>{decision?.action === "delete" ? "확인한 원격 일정을 삭제합니다. 원격 내용이 바뀌면 삭제하지 않고 다시 비교를 요청합니다." : decision?.action === "cancel" ? "로컬 변경 요청을 취소하고 현재 원격 상태를 유지합니다. 아직 전송하지 않은 새 일정은 로컬에서도 제거됩니다." : decision?.action === "remote" ? "현재 Google Calendar 내용으로 로컬 상태를 맞춥니다. 원격 일정이 삭제됐다면 로컬 일정도 제거됩니다." : "확인한 최신 원격 상태를 기준으로 적용합니다. 그동안 원격 내용이 바뀌었다면 다시 비교해야 합니다."}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={pending}>돌아가기</AlertDialogCancel><AlertDialogAction disabled={pending || stale} onClick={(event) => { event.preventDefault(); void resolve(); }}>{pending ? "처리 중…" : "확인하고 적용"}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </section>;
}

function EventComparison({ label, payload, remote, deleted, timeZone }: { label: string; payload?: Record<string, unknown>; remote?: GoogleCalendarEvent | null; deleted?: boolean; timeZone: string }) {
  const input = payload ? intentPayloadSchema.safeParse(payload) : undefined;
  const details = input?.success ? { title: input.data.summary, description: input.data.description, location: input.data.location, start: input.data.startsAt, end: input.data.endsAt, allDay: input.data.allDay, zone: input.data.timeZone } : remote ? { title: remote.summary ?? "제목 없음", description: remote.description, location: remote.location, start: remote.start?.date ?? remote.start?.dateTime, end: remote.end?.date ?? remote.end?.dateTime, allDay: !!remote.start?.date, zone: remote.start?.timeZone } : undefined;
  const renderTime = (value?: string) => { if (!value) return "시간 없음"; if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value; const date = new Date(value); return Number.isNaN(date.getTime()) ? "시간 확인 필요" : new Intl.DateTimeFormat("ko-KR", { timeZone: details?.zone ?? timeZone, dateStyle: "medium", timeStyle: "short" }).format(date); };
  return <div className="min-w-0 space-y-2 rounded-lg border bg-card p-3"><h4 className="text-xs font-semibold text-muted-foreground">{label}</h4>{deleted ? <p className="text-sm">이 일정을 삭제할 요청입니다.</p> : remote === null || remote?.status === "cancelled" ? <p className="text-sm">원격 일정이 없습니다.</p> : details ? <><p className="break-words font-medium">{details.title}</p><p className="text-xs">{renderTime(details.start)} → {renderTime(details.end)}{details.allDay && " · 종일 (종료일 제외)"}</p>{details.location && <p className="break-words text-xs">장소: {details.location}</p>}{details.description && <p className="whitespace-pre-wrap break-words text-xs text-muted-foreground">{details.description}</p>}</> : <p className="text-sm">로컬 변경 내용을 확인할 수 없습니다.</p>}</div>;
}

function RecoveryEdit({ initialValue, timeZone, disabled, onApply }: { initialValue: CalendarEventInput; timeZone: string; disabled: boolean; onApply: (payload: CalendarEventInput) => void }) {
  const [draft, setDraft] = useState(() => calendarRecoveryDraft(initialValue, timeZone));
  const [error, setError] = useState<string>();
  function apply(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const parsed = intentPayloadSchema.safeParse(calendarRecoveryPayload(initialValue, draft, timeZone));
      if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "내용과 시간 범위를 확인하세요."); return; }
      setError(undefined); onApply(parsed.data);
    } catch { setError("날짜와 시간 범위를 확인하세요."); }
  }
  const update = (key: keyof typeof draft, value: string) => setDraft((current) => ({ ...current, [key]: value }));
  return <form onSubmit={apply} className="space-y-3 rounded-lg border p-3">
    <div className="space-y-1"><Label htmlFor="recovery-title">일정 제목</Label><Input id="recovery-title" value={draft.summary} onChange={(event) => update("summary", event.target.value)} maxLength={1024} required disabled={disabled} /></div>
    <div className="space-y-1"><Label htmlFor="recovery-location">장소</Label><Input id="recovery-location" value={draft.location} onChange={(event) => update("location", event.target.value)} maxLength={1024} disabled={disabled} /></div>
    <div className="space-y-1"><Label htmlFor="recovery-description">설명</Label><Textarea id="recovery-description" value={draft.description} onChange={(event) => update("description", event.target.value)} maxLength={8192} disabled={disabled} /></div>
    <p className="text-xs text-muted-foreground">{initialValue.allDay ? "종일 일정 · 마지막 날짜를 포함합니다." : `시간대 ${initialValue.timeZone ?? timeZone}`}</p>
    <div className="grid gap-3 sm:grid-cols-2"><div className="space-y-1"><Label htmlFor="recovery-start">시작 날짜</Label><DatePicker id="recovery-start" value={draft.startDate} onValueChange={(value) => update("startDate", value)} ariaLabel="시작 날짜" required disabled={disabled} /></div><div className="space-y-1"><Label htmlFor="recovery-end">{initialValue.allDay ? "마지막 날짜" : "종료 날짜"}</Label><DatePicker id="recovery-end" value={draft.endDate} onValueChange={(value) => update("endDate", value)} ariaLabel={initialValue.allDay ? "마지막 날짜" : "종료 날짜"} minValue={draft.startDate} required disabled={disabled} /></div>{!initialValue.allDay && <><div className="space-y-1"><Label htmlFor="recovery-start-time">시작 시간</Label><TimePicker id="recovery-start-time" value={draft.startTime} onValueChange={(value) => update("startTime", value)} ariaLabel="시작 시간" minuteStep={1} required disabled={disabled} /></div><div className="space-y-1"><Label htmlFor="recovery-end-time">종료 시간</Label><TimePicker id="recovery-end-time" value={draft.endTime} onValueChange={(value) => update("endTime", value)} ariaLabel="종료 시간" minuteStep={1} required disabled={disabled} /></div></>}</div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}<Button type="submit" disabled={disabled}>수정한 내용 적용</Button>
  </form>;
}
