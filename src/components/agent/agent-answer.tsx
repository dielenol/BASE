"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";
import type { AgentRunDto } from "@/modules/agent-runs/repository";
import { AgentPlan } from "./today-agent";

export const statuses: Record<string, string> = { queued: "답변 대기 중", running: "답변을 준비하고 있어요", failed: "답변 실패", interrupted: "답변 중단", cancelled: "취소됨" };
const phases = { starting: "답변 시작 중", retrieving: "저장된 자료 확인 중", drafting: "답변 작성 중", finalizing: "답변 마무리 중" };
const measured = (value: number | null | undefined) => value == null ? "미측정" : value.toLocaleString("ko-KR");
const internalUrl = (value: string) => value.startsWith("/") && !value.startsWith("//") ? value : undefined;
const dateTime = (value: string) => new Intl.DateTimeFormat("ko-KR", { dateStyle: "short", timeStyle: "short" }).format(new Date(value));

export function AgentMetadata({ run }: { run: AgentRunDto }) {
  const telemetry = run.progress?.telemetry;
  const active = run.status === "running" || run.status === "queued";
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    let live = true;
    void Promise.resolve().then(() => { if (live) setNow(Date.now()); });
    const timer = setInterval(() => setNow(Date.now()), active ? 1000 : 60_000);
    return () => { live = false; clearInterval(timer); };
  }, [active]);
  const startedAt = telemetry?.startedAt ?? run.startedAt;
  const elapsed = active && startedAt && now ? Math.max(0, now - Date.parse(startedAt)) : telemetry?.elapsedMs;
  const effort = telemetry?.reasoningEffort ?? (telemetry?.defaultReasoningEffort ? `${telemetry.defaultReasoningEffort} (모델 기본값)` : null);
  return <Collapsible className="min-w-0 text-xs text-muted-foreground">
    <CollapsibleTrigger asChild><Button size="content" variant="ghost" className="w-full flex-wrap justify-start gap-x-3 px-0 text-left text-xs text-muted-foreground" aria-label="실행 정보 펼치기">
      <span className="break-all">{telemetry?.model ?? (active ? "모델 확인 중" : "모델 미측정")}</span><span>{effort ? `추론 강도: ${effort}` : active ? "추론 강도 확인 중" : "추론 강도 미측정"}</span><span>{elapsed == null ? "소요 시간 미측정" : `${(elapsed / 1000).toFixed(1)}초`}</span><span>토큰 {measured(telemetry?.usage.totalTokens)}</span>
    </Button></CollapsibleTrigger>
    <CollapsibleContent className="space-y-2 rounded-lg border p-3">
      <p>이 답변의 사용량 · 입력 {measured(telemetry?.usage.inputTokens)} · 출력 {measured(telemetry?.usage.outputTokens)} · 합계 {measured(telemetry?.usage.totalTokens)}</p>
      <p>입력 중 캐시 {measured(telemetry?.usage.cachedInputTokens)} · 출력 중 추론 {measured(telemetry?.usage.reasoningOutputTokens)} (합계에 포함)</p>
      {telemetry?.rateLimits ? <div className="space-y-1"><p className="font-medium">운영 계정 전체 한도</p><p>관측 {dateTime(telemetry.rateLimits.observedAt)} · {now == null ? "관측 시점 기준" : `${Math.max(0, Math.floor((now - Date.parse(telemetry.rateLimits.observedAt)) / 60000))}분 전`} · 다른 대화와 공유</p>{telemetry.rateLimits.windows.map((window) => <p key={window.id}>{window.windowMinutes == null ? window.id : `${window.windowMinutes}분 한도`}: {window.usedPercent}% 사용 · {window.resetsAt ? `${dateTime(window.resetsAt)} 초기화` : "초기화 시점 미측정"}</p>)}</div> : <p>운영 계정 전체 한도: 미측정</p>}
    </CollapsibleContent>
  </Collapsible>;
}

type Action = AgentRunDto["actions"][number];
const actionNames: Record<string, string> = { knowledge_create: "지식 노트 생성", knowledge_update: "지식 노트 전체 내용 교체", task_create: "할 일 생성", task_move: "할 일 이동" };
const fieldNames: Record<string, string> = { title: "제목", content: "내용", contentMarkdown: "내용", notes: "메모", status: "상태", plannedOn: "계획일" };
function PreviewFields({ value }: { value: Record<string, unknown> }) {
  return <dl className="space-y-2">{Object.entries(value).map(([field, item]) => <div key={field}><dt className="text-xs text-muted-foreground">{fieldNames[field] ?? field}</dt><dd className="whitespace-pre-wrap break-words text-sm [overflow-wrap:anywhere]">{item == null ? "미지정" : typeof item === "string" ? item : JSON.stringify(item)}</dd></div>)}</dl>;
}
function ActionCard({ action, refresh, onNavigate }: { action: Action; refresh: () => Promise<void>; onNavigate?: () => void }) {
  const router = useRouter();
  const [resolved, setResolved] = useState<Action | null>(null);
  // An accepted receipt survives a stale pending refresh; a new server outcome
  // also updates a card that was approved from another surface.
  if (action.status !== "pending" && resolved !== action) setResolved(action);
  const current = action.status !== "pending" ? action : resolved ?? action;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const preview = current.payload.preview as { operation?: string; before?: Record<string, unknown>; after?: Record<string, unknown>; sourceUrl?: string } | undefined;
  async function decide(decision: "approve" | "reject") {
    if (lock.current || current.status !== "pending") return;
    lock.current = true; setPending(true); setError("");
    try {
      const data = await requestJson<{ action: Action }>(`/api/v1/agent/actions/${current.id}/${decision}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ expectedHash: current.payloadHash }) });
      if (mounted.current) setResolved(data.action);
      await refresh();
      if (decision === "approve") router.refresh();
    } catch (cause) { if (mounted.current) setError(getClientRequestMessage(cause)); }
    finally { lock.current = false; if (mounted.current) setPending(false); }
  }
  const receipt = current.applicationResult;
  return <section aria-label={actionNames[current.kind] ?? "변경 제안"} className="min-w-0 space-y-3 rounded-xl border bg-muted/20 p-3">
    <div className="flex flex-wrap items-center gap-2"><p className="text-sm font-medium">{actionNames[current.kind] ?? "변경 제안"}</p><Badge variant="secondary">{current.status === "pending" ? "승인 대기" : current.status === "applied" ? "반영 완료" : "거절됨"}</Badge></div>
    {current.kind === "knowledge_update" ? <p className="text-xs text-muted-foreground">승인하면 원본 노트의 전체 내용을 아래 내용으로 교체합니다.</p> : null}
    {preview?.before ? <Collapsible><CollapsibleTrigger asChild><Button size="content" variant="outline">변경 전 전체 내용 확인</Button></CollapsibleTrigger><CollapsibleContent className="mt-2 max-h-64 overflow-y-auto rounded-lg border p-3"><PreviewFields value={preview.before} /></CollapsibleContent></Collapsible> : null}
    <div className="max-h-72 overflow-y-auto rounded-lg border bg-background p-3"><p className="mb-2 text-xs font-medium text-muted-foreground">반영할 내용</p><PreviewFields value={preview?.after ?? current.payload} /></div>
    {preview?.sourceUrl && internalUrl(preview.sourceUrl) ? <Link className="text-sm underline" href={preview.sourceUrl} onClick={onNavigate}>원본 확인</Link> : null}
    {current.status === "pending" ? <div className="flex flex-wrap gap-2"><Button size="content" disabled={pending} onClick={() => void decide("approve")}>확인하고 반영</Button><Button size="content" variant="outline" disabled={pending} onClick={() => void decide("reject")}>변경 거절</Button></div> : null}
    {receipt ? <p role="status" className="text-sm">반영 완료 · {internalUrl(receipt.url) ? <Link href={receipt.url} onClick={onNavigate} className="break-words underline">{receipt.title ?? "반영 결과 확인"}</Link> : "반영 결과를 확인했습니다."}</p> : null}
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
  </section>;
}

export function AgentAnswer({ run, refresh, onNavigate }: { run: AgentRunDto; refresh: () => Promise<void>; onNavigate?: () => void }) {
  const completed = run.status === "succeeded" && run.result;
  return <div className="mr-auto w-full min-w-0 space-y-3 rounded-2xl rounded-tl-sm border bg-background p-3.5">
    <p className="text-xs font-medium text-muted-foreground">BASE의 답변</p>
    {completed ? <><p className="whitespace-pre-wrap break-words text-sm leading-relaxed [overflow-wrap:anywhere]">{completed.summary}</p>{completed.recommendations.map((item) => {
      const task = run.context.tasks.find((row) => row.id === item.taskId) ?? run.sources?.find((source) => source.kind === "task" && source.id === item.taskId);
      return <div key={item.taskId} className="space-y-1 border-t pt-2"><Link href={task?.url ?? `/tasks?taskId=${item.taskId}`} onClick={onNavigate} className="break-words text-sm underline [overflow-wrap:anywhere]">{task?.title ?? "작업 원본 확인"}</Link><p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-muted-foreground">{item.reason}</p></div>;
    })}{completed.safetyWarnings.map((warning, index) => <p key={index} className="break-words text-sm text-muted-foreground">{warning}</p>)}</> : <>
      <Badge variant="secondary">{run.progress && (run.status === "running" || run.status === "queued") ? phases[run.progress.phase] : statuses[run.status] ?? "답변 확인 중"}</Badge>
      {run.progress?.draftText ? <div className="space-y-1"><p className="text-xs text-muted-foreground">{run.status === "running" || run.status === "queued" ? "작성 중인 답변 · 아직 완료되지 않았습니다." : "완료되지 않은 답변 · 중단 전 내용입니다."}</p><p className="whitespace-pre-wrap break-words text-sm leading-relaxed [overflow-wrap:anywhere]">{run.progress.draftText}</p></div> : null}
      {["failed", "interrupted"].includes(run.status) ? <p className="text-sm text-muted-foreground">답변을 완료하지 못했습니다. 질문을 다시 입력해 요청해주세요.</p> : null}
    </>}
    <AgentMetadata run={run} />
    {completed && run.sources?.length ? <Collapsible><CollapsibleTrigger asChild><Button size="content" variant="outline">참고 자료 {run.sources.length}개</Button></CollapsibleTrigger><CollapsibleContent className="mt-2 space-y-2">{run.sources.map((source) => <div key={source.sourceId} className="min-w-0 rounded-lg border p-3">{internalUrl(source.url) ? <Link href={source.url} onClick={onNavigate} className="break-words text-sm font-medium underline">{source.title}</Link> : <p className="break-words text-sm font-medium">{source.title}</p>}<p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">{source.excerpt}</p></div>)}</CollapsibleContent></Collapsible> : null}
    {completed ? run.actions?.map((action) => <ActionCard key={action.id} action={action} refresh={refresh} onNavigate={onNavigate} />) : null}
    {completed && completed.recommendations.length ? <Collapsible><CollapsibleTrigger asChild><Button size="content" variant="outline">계획 미리보기</Button></CollapsibleTrigger><CollapsibleContent><AgentPlan runId={run.id} /></CollapsibleContent></Collapsible> : null}
  </div>;
}
