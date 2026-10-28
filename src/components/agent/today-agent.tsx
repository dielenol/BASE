"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { ClientRequestError, getClientRequestMessage, requestJson } from "@/lib/client-request";
import { startVisiblePolling } from "@/lib/visible-polling";
import type { AgentRunDto } from "@/modules/agent-runs/repository";
import type { AgentPlanDto } from "@/modules/agent-plans/types";

function contextWarnings(cause: unknown): string[] {
  if (!(cause instanceof ClientRequestError) || cause.code !== "AGENT_CONTEXT_INCOMPLETE" || typeof cause.payload !== "object" || !cause.payload) return [];
  const details = (cause.payload as { details?: { warnings?: unknown } }).details;
  return Array.isArray(details?.warnings) ? details.warnings.filter((warning): warning is string => typeof warning === "string").slice(0, 10).map((warning) => warning.slice(0, 500)) : [];
}
const labels: Record<string, string> = { queued: "실행 대기", running: "오늘을 정리하고 있어요", succeeded: "정리 완료", failed: "실행 실패", cancelled: "실행 취소", interrupted: "실행 중단" };
const json = (data: unknown) => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });

export function TodayAgent() {
  const [run, setRun] = useState<AgentRunDto | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [pollingStoppedId, setPollingStoppedId] = useState<string | null>(null);
  const [pollingCycle, setPollingCycle] = useState(0);
  const mutation = useRef(false);
  const sequence = useRef(0);
  const mounted = useRef(false);
  const requestId = useRef<string | null>(null);
  const runId = run?.id;
  const active = run?.status === "queued" || run?.status === "running";
  useEffect(() => {
    mounted.current = true;
    const controller = new AbortController();
    const current = ++sequence.current;
    void requestJson<{ runs: AgentRunDto[]; enabled: boolean }>("/api/v1/agent/runs", { signal: controller.signal })
      .then((data) => { if (mounted.current && sequence.current === current) { setRun(data.runs[0] ?? null); setEnabled(data.enabled); setLoaded(true); } })
      .catch((cause) => { if (!controller.signal.aborted && sequence.current === current) { setError(getClientRequestMessage(cause)); setLoaded(true); } });
    return () => { mounted.current = false; controller.abort(); };
  }, []);
  useEffect(() => {
    if (!active || !runId) return;
    let stopped = false;
    const id = runId;
    const stop = startVisiblePolling({
      maxElapsedMs: 600_000,
      poll: async (signal) => {
        if (mutation.current) return;
        const current = ++sequence.current;
        try {
          const data = await requestJson<{ run: AgentRunDto }>(`/api/v1/agent/runs/${id}`, { signal });
          if (!stopped && !signal.aborted && sequence.current === current) { setRun(data.run); setError(""); }
        } catch (cause) { if (!stopped && !signal.aborted && sequence.current === current) setError(getClientRequestMessage(cause)); }
      },
      onExpire: () => setPollingStoppedId(id),
    });
    return () => { stopped = true; stop(); };
  }, [active, runId, pollingCycle]);
  async function change(cancel = false) {
    if (mutation.current) return;
    mutation.current = true; sequence.current++; setPending(true); setError(""); setWarnings([]);
    try {
      if (!requestId.current) requestId.current = crypto.randomUUID();
      const data = await requestJson<{ run: AgentRunDto }>(cancel && run ? `/api/v1/agent/runs/${run.id}/cancel` : "/api/v1/agent/runs", json(cancel ? {} : { requestId: requestId.current }));
      if (mounted.current) { setRun(data.run); requestId.current = null; }
    } catch (cause) { if (mounted.current) { setError(getClientRequestMessage(cause)); setWarnings(contextWarnings(cause)); } }
    finally { mutation.current = false; if (mounted.current) setPending(false); }
  }
  return <Card id="today-agent" className="min-w-0"><CardHeader><CardTitle>오늘 정리</CardTitle><CardDescription>저장된 할 일과 일정을 바탕으로 오늘 할 일 세 개와 선택 이유를 제안합니다.</CardDescription></CardHeader><CardContent className="space-y-4">
    {!loaded ? <p role="status" className="text-sm">최근 결과를 불러오는 중…</p> : <>
      {!enabled ? <p className="text-sm text-muted-foreground">실행 서비스 연결이 필요합니다. <Link href="/settings#settings-agent" className="underline">연결 설정 확인</Link></p> : null}
      <div className="flex flex-wrap items-center gap-2"><Button size="content" disabled={!enabled || pending || active} onClick={() => void change()}>오늘 정리</Button>{active ? <Button size="content" variant="outline" disabled={pending} onClick={() => void change(true)}>실행 취소</Button> : null}{run ? <Badge variant="secondary">{labels[run.status] ?? run.status}</Badge> : null}</div>
      {!run ? <p className="text-sm text-muted-foreground">아직 정리한 결과가 없습니다. 페이지를 닫아도 실행은 계속됩니다.</p> : <>
        <p className="text-xs text-muted-foreground">조회 시점 {new Intl.DateTimeFormat("ko-KR", { dateStyle: "short", timeStyle: "short", timeZone: run.context.timeZone }).format(new Date(run.context.asOf))} · {run.context.timeZone}</p>
        {active ? <p role="status" className="text-sm">{labels[run.status]}. 나중에 이 화면에서 결과를 다시 볼 수 있습니다.</p> : null}
        {active && pollingStoppedId === runId ? <div className="space-y-2"><p role="status" className="text-sm text-muted-foreground">자동 상태 확인을 잠시 멈췄습니다. 실행은 계속될 수 있으니 나중에 다시 확인해주세요.</p><Button size="content" variant="outline" disabled={pending} onClick={() => { setPollingStoppedId(null); setPollingCycle((cycle) => cycle + 1); }}>실행 상태 다시 확인</Button></div> : null}
        {["failed", "interrupted"].includes(run.status) ? <p role="status" className="text-sm">정리를 완료하지 못했습니다. 연결 상태를 확인하고 다시 실행해주세요.</p> : null}
        {run.status === "cancelled" ? <p role="status" className="text-sm">실행을 취소했습니다.</p> : null}
        {run.result ? <div className="space-y-4"><p className="whitespace-pre-wrap break-words text-sm">{run.result.summary}</p><ol className="space-y-3">{run.result.recommendations.map((item) => {
          const task = run.context.tasks.find(({ id }) => id === item.taskId);
          return <li key={item.taskId} className="space-y-1 rounded-lg border p-3"><Link href={task?.url ?? `/tasks?taskId=${item.taskId}`} className="break-words text-sm font-medium underline">{task?.title ?? "작업 원본 확인"}</Link><p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{item.reason}</p></li>;
        })}</ol>{run.result.safetyWarnings.map((warning, index) => <p key={index} className="break-words text-sm text-muted-foreground">{warning}</p>)}<AgentPlan key={run.id} runId={run.id} /></div> : null}
      </>}
    </>}
    {error ? <p role="alert" className="break-words text-sm text-destructive">{error}</p> : null}{warnings.length ? <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">{warnings.map((warning, index) => <li key={index} className="break-words">{warning}</li>)}</ul> : null}
  </CardContent></Card>;
}

export function AgentPlan({ runId }: { runId: string }) {
  const router = useRouter();
  const [proposal, setProposal] = useState<AgentPlanDto | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [mode, setMode] = useState("current");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [pollingStoppedId, setPollingStoppedId] = useState<string | null>(null);
  const [pollingCycle, setPollingCycle] = useState(0);
  const lock = useRef(false);
  const mounted = useRef(false);
  const revision = useRef(0);
  useEffect(() => {
    mounted.current = true;
    const controller = new AbortController();
    const current = revision.current;
    void requestJson<{ proposals: AgentPlanDto[] }>(`/api/v1/agent/runs/${runId}/plan`, { signal: controller.signal }).then(({ proposals }) => {
      if (mounted.current && current === revision.current) { const latest = proposals[0] ?? null; setProposal(latest); setSelected(latest?.selectedTaskIds ?? latest?.preview.proposals.map(({ taskId }) => taskId) ?? []); }
    }).catch((cause) => { if (!controller.signal.aborted && current === revision.current) setError(getClientRequestMessage(cause)); });
    return () => { mounted.current = false; controller.abort(); };
  }, [runId]);
  const syncPending = proposal?.syncStatus === "pending" && !!proposal.applicationResult;
  const proposalId = proposal?.id;
  useEffect(() => {
    if (!syncPending || !proposalId) return;
    let stopped = false;
    const stop = startVisiblePolling({
      poll: async (signal) => {
        if (lock.current) return;
        const current = revision.current;
        try {
          const data = await requestJson<{ proposals: AgentPlanDto[] }>(`/api/v1/agent/runs/${runId}/plan`, { signal });
          const latest = data.proposals.find(({ id }) => id === proposalId);
          if (!stopped && !signal.aborted && current === revision.current && latest) { setProposal(latest); setError(""); }
        } catch (cause) { if (!stopped && !signal.aborted && current === revision.current) setError(getClientRequestMessage(cause)); }
      },
      onExpire: () => setPollingStoppedId(proposalId),
    });
    return () => { stopped = true; stop(); };
  }, [runId, proposalId, syncPending, pollingCycle]);
  async function act(action: "preview" | "approve" | "reject") {
    if (lock.current) return;
    lock.current = true; revision.current++; setPending(true); setError(""); setWarnings([]);
    try {
      const endpoint = action === "preview" ? `/api/v1/agent/runs/${runId}/plan` : `/api/v1/agent/proposals/${proposal!.id}/${action}`;
      const body = action === "preview" ? { mode } : action === "approve" ? { taskIds: selected, expectedHash: proposal!.payloadHash } : {};
      const data = await requestJson<{ proposal: AgentPlanDto }>(endpoint, json(body));
      if (mounted.current) { setProposal(data.proposal); setSelected(data.proposal.selectedTaskIds ?? data.proposal.preview.proposals.map(({ taskId }) => taskId)); if (action === "approve") router.refresh(); }
    } catch (cause) {
      if (mounted.current) { setWarnings(contextWarnings(cause)); setError(cause instanceof ClientRequestError && cause.status === 409 ? "내용이 변경되었거나 미리보기가 만료되었습니다. 새 미리보기를 만든 뒤 다시 확인해주세요." : getClientRequestMessage(cause)); if (cause instanceof ClientRequestError && cause.status === 409) setProposal(null); }
    } finally { lock.current = false; if (mounted.current) setPending(false); }
  }
  const applied = proposal?.applicationResult;
  return <div className="space-y-3 border-t pt-4"><p className="text-sm font-medium">추천 작업을 일정에 배치</p><div className="flex flex-wrap items-end gap-2"><div className="min-w-0 flex-1 space-y-1"><Label htmlFor={`agent-period-${runId}`}>배치 기간</Label><SearchableSelect id={`agent-period-${runId}`} value={mode} disabled={pending} onValueChange={setMode} options={[{ value: "current", label: "이번 주 남은 시간" }, { value: "next", label: "다음 주" }]} /></div><Button size="content" variant="outline" disabled={pending} onClick={() => void act("preview")}>일정 배치 미리보기</Button></div>
    {proposal ? <div className="space-y-3 rounded-lg border p-3">
      {applied ? <><p role="status" className="text-sm">BASE 반영 완료 · 시간 블록 {applied.timeBlockIds.length}개. {proposal.syncStatus === "synced" ? "Google Calendar 동기화 완료." : proposal.syncStatus === "failed" ? "Google Calendar 동기화 실패. BASE에 반영한 변경은 유지됩니다." : proposal.syncStatus === "pending" ? "Google Calendar 동기화 중입니다." : "Google Calendar 동기화 상태를 확인할 수 없습니다."} <Link href={proposal.syncStatus === "failed" ? "/settings#settings-calendar" : "/calendar"} className="underline">{proposal.syncStatus === "failed" ? "동기화 복구 확인" : "일정 확인"}</Link></p>{syncPending && pollingStoppedId === proposalId ? <div className="space-y-2"><p role="status" className="text-sm text-muted-foreground">자동 상태 확인을 잠시 멈췄습니다. 동기화는 계속될 수 있으니 나중에 다시 확인해주세요.</p><Button size="content" variant="outline" disabled={pending} onClick={() => { setPollingStoppedId(null); setPollingCycle((cycle) => cycle + 1); }}>동기화 상태 다시 확인</Button></div> : null}</> : proposal.status === "rejected" ? <p role="status" className="text-sm">이 배치 제안을 거절했습니다.</p> : <>
        <p className="text-xs text-muted-foreground">{proposal.preview.timeZone} · {proposal.preview.period.start} ~ {proposal.preview.period.end} · 확인 후 선택한 일정만 반영합니다. · 만료 {new Intl.DateTimeFormat("ko-KR", { hour: "2-digit", minute: "2-digit", timeZone: proposal.preview.timeZone }).format(new Date(proposal.expiresAt))}</p>
        {proposal.preview.proposals.length ? proposal.preview.proposals.map((item) => <div key={item.taskId} className="flex items-start gap-3"><Checkbox id={`agent-plan-${item.taskId}`} disabled={pending} checked={selected.includes(item.taskId)} onCheckedChange={(checked) => setSelected((ids) => checked ? [...ids, item.taskId] : ids.filter((id) => id !== item.taskId))} /><div className="min-w-0 space-y-1"><Label htmlFor={`agent-plan-${item.taskId}`} className="break-words leading-5">{item.title}</Label><p className="text-xs text-muted-foreground">현재 계획일: {item.beforePlannedOn ?? "미지정"}<br />새 배치: {item.day} · {new Intl.DateTimeFormat("ko-KR", { hour: "2-digit", minute: "2-digit", timeZone: proposal.preview.timeZone }).format(new Date(item.startsAt))} ~ {new Intl.DateTimeFormat("ko-KR", { hour: "2-digit", minute: "2-digit", timeZone: proposal.preview.timeZone }).format(new Date(item.endsAt))} · {item.durationMinutes}분</p></div></div>) : <p className="text-sm">배치 가능한 추천 작업이 없습니다. 예상 시간과 빈 시간을 확인해주세요.</p>}
        <div className="flex flex-wrap gap-2"><Button size="content" disabled={pending || !selected.length} onClick={() => void act("approve")}>선택한 일정 반영</Button><Button size="content" variant="outline" disabled={pending} onClick={() => void act("reject")}>제안 거절</Button></div>
      </>}
    </div> : null}{error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}{warnings.length ? <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">{warnings.map((warning, index) => <li key={index} className="break-words">{warning}</li>)}</ul> : null}
  </div>;
}
