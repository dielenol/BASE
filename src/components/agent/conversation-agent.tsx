"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Textarea } from "@/components/ui/textarea";
import { ClientRequestError, getClientRequestMessage, requestJson } from "@/lib/client-request";
import type { AgentRunDto } from "@/modules/agent-runs/repository";

type Conversation = { id: string; title: string; createdAt: string; updatedAt: string };
type Detail = { conversation: Conversation; runs: AgentRunDto[] };
const statuses: Record<string, string> = { queued: "답변 대기 중", running: "답변을 준비하고 있어요", failed: "답변 실패", interrupted: "답변 중단", cancelled: "취소됨" };
const post = (body: unknown) => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
function publicWarnings(cause: unknown) {
  if (!(cause instanceof ClientRequestError) || !cause.payload || typeof cause.payload !== "object") return [];
  const warnings = (cause.payload as { details?: { warnings?: unknown } }).details?.warnings;
  return Array.isArray(warnings) ? warnings.filter((item): item is string => typeof item === "string").slice(0, 10).map((item) => item.slice(0, 500)) : [];
}

export function ConversationAgent() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [enabled, setEnabled] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [selectedId, setSelectedId] = useState("");
  const [detail, setDetail] = useState<Detail | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const mounted = useRef(false);
  const selected = useRef("");
  const readVersion = useRef(0);
  const mutation = useRef(false);
  const requests = useRef(new Map<string, { prompt: string; id: string }>());
  const active = detail?.runs.find((run) => run.status === "queued" || run.status === "running");
  const activeId = active?.id;
  const draft = drafts[selectedId] ?? "";
  const turnLimit = (detail?.runs.length ?? 0) >= 20;

  function choose(id: string) {
    selected.current = id;
    readVersion.current++;
    setSelectedId(id); setDetail(null); setError(""); setWarnings([]);
  }
  useEffect(() => {
    mounted.current = true;
    const controller = new AbortController();
    void requestJson<{ conversations: Conversation[]; enabled: boolean }>("/api/v1/agent/conversations", { signal: controller.signal })
      .then((data) => {
        if (!mounted.current || controller.signal.aborted) return;
        setConversations(data.conversations); setEnabled(data.enabled); setLoaded(true);
        const id = data.conversations[0]?.id ?? "";
        selected.current = id; setSelectedId(id);
      }).catch((cause) => { if (!controller.signal.aborted && mounted.current) { setLoaded(true); setError(getClientRequestMessage(cause)); } });
    return () => { mounted.current = false; controller.abort(); };
  }, []);
  useEffect(() => {
    if (!selectedId) return;
    const controller = new AbortController();
    const version = ++readVersion.current;
    void requestJson<Detail>(`/api/v1/agent/conversations/${selectedId}`, { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted && mounted.current && selected.current === selectedId && version === readVersion.current) setDetail(data);
    }).catch((cause) => { if (!controller.signal.aborted && mounted.current && selected.current === selectedId && version === readVersion.current) setError(getClientRequestMessage(cause)); });
    return () => controller.abort();
  }, [selectedId]);
  useEffect(() => {
    if (!activeId || !selectedId) return;
    let stopped = false;
    let busy = false;
    let controller: AbortController | undefined;
    async function poll() {
      if (document.visibilityState !== "visible" || busy || mutation.current) return;
      busy = true;
      const version = ++readVersion.current;
      controller = new AbortController();
      try {
        const { run } = await requestJson<{ run: AgentRunDto }>(`/api/v1/agent/runs/${activeId}`, { signal: controller.signal });
        if (!stopped && mounted.current && selected.current === selectedId && version === readVersion.current) {
          setDetail((current) => current?.conversation.id === selectedId ? { ...current, runs: current.runs.map((item) => item.id === run.id ? run : item) } : current);
        }
      } catch (cause) { if (!stopped && !controller.signal.aborted && selected.current === selectedId && version === readVersion.current) setError(getClientRequestMessage(cause)); }
      finally { busy = false; }
    }
    const timer = setInterval(() => void poll(), 2000);
    const visible = () => { if (document.visibilityState === "visible") void poll(); };
    document.addEventListener("visibilitychange", visible);
    return () => { stopped = true; clearInterval(timer); controller?.abort(); document.removeEventListener("visibilitychange", visible); };
  }, [activeId, selectedId]);

  async function change(action: "create" | "send" | "cancel") {
    if (mutation.current || (action === "send" && (!detail || !draft.trim() || active || turnLimit))) return;
    mutation.current = true; readVersion.current++; setPending(true); setError(""); setWarnings([]);
    const id = selected.current;
    const prompt = draft.trim();
    try {
      if (action === "create") {
        const data = await requestJson<{ conversation: Conversation }>("/api/v1/agent/conversations", post({}));
        if (mounted.current) { setConversations((rows) => [data.conversation, ...rows]); choose(data.conversation.id); }
      } else {
        if (action === "send") {
          let request = requests.current.get(id);
          if (!request || request.prompt !== prompt) { request = { prompt, id: crypto.randomUUID() }; requests.current.set(id, request); }
          const { run } = await requestJson<{ run: AgentRunDto }>(`/api/v1/agent/conversations/${id}/turns`, post({ requestId: request.id, prompt }));
          if (mounted.current) {
            requests.current.delete(id);
            setDrafts((current) => current[id]?.trim() === prompt ? { ...current, [id]: "" } : current);
            if (selected.current === id) setDetail((current) => current?.conversation.id === id ? { ...current, runs: current.runs.some((item) => item.id === run.id) ? current.runs.map((item) => item.id === run.id ? run : item) : [...current.runs, run] } : current);
          }
        } else if (activeId) {
          const { run } = await requestJson<{ run: AgentRunDto }>(`/api/v1/agent/runs/${activeId}/cancel`, post({}));
          if (mounted.current && selected.current === id) setDetail((current) => current?.conversation.id === id ? { ...current, runs: current.runs.map((item) => item.id === run.id ? run : item) } : current);
        }
      }
    } catch (cause) { if (mounted.current && selected.current === id) { setError(getClientRequestMessage(cause)); setWarnings(publicWarnings(cause)); } }
    finally { mutation.current = false; if (mounted.current) setPending(false); }
  }

  return <Card id="agent-conversation" className="min-w-0"><CardHeader><CardTitle>BASE와 대화</CardTitle><CardDescription>저장된 할 일과 일정을 바탕으로 질문하고 이어서 이야기하세요.</CardDescription></CardHeader><CardContent className="space-y-4">
    {!loaded ? <p role="status" className="text-sm">대화 목록을 불러오는 중…</p> : !enabled ? <p role="status" className="text-sm text-muted-foreground">대화 기능을 준비하고 있습니다. 오늘 정리에서 실행 연결을 확인해주세요.</p> : <>
      <div className="flex flex-wrap items-end gap-2"><div className="min-w-0 flex-1 space-y-2"><Label htmlFor="agent-conversation-select">대화</Label><SearchableSelect id="agent-conversation-select" value={selectedId} disabled={pending || !conversations.length} onValueChange={choose} placeholder="새 대화를 시작하세요" options={conversations.map((item) => ({ value: item.id, label: `${item.title} · ${new Intl.DateTimeFormat("ko-KR", { dateStyle: "short", timeStyle: "short" }).format(new Date(item.createdAt))}` }))} /></div><Button size="content" variant="outline" disabled={pending} onClick={() => void change("create")}>새 대화</Button></div>
      {!selectedId ? <p className="text-sm text-muted-foreground">아직 대화가 없습니다. 새 대화를 만들고 궁금한 내용을 적어주세요.</p> : !detail ? <p role="status" className="text-sm">선택한 대화를 불러오는 중…</p> : <>
        <ol aria-label="대화 메시지" className="space-y-4">{detail.runs.map((run) => <li key={run.id} className="space-y-3">
          <div className="rounded-lg bg-muted p-3"><p className="mb-1 text-xs font-medium text-muted-foreground">내 질문</p><p className="whitespace-pre-wrap break-words text-sm">{run.prompt}</p></div>
          {run.status === "succeeded" && run.result ? <div className="space-y-2 rounded-lg border p-3"><p className="text-xs font-medium text-muted-foreground">BASE의 답변</p><p className="whitespace-pre-wrap break-words text-sm">{run.result.summary}</p>{run.result.recommendations.map((item) => {
            const task = run.context.tasks.find((row) => row.id === item.taskId);
            return <div key={item.taskId} className="space-y-1 border-t pt-2"><Link href={task?.url ?? `/tasks?taskId=${item.taskId}`} className="break-words text-sm underline">{task?.title ?? "작업 원본 확인"}</Link><p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{item.reason}</p></div>;
          })}{run.result.safetyWarnings.map((warning, index) => <p key={index} className="break-words text-sm text-muted-foreground">{warning}</p>)}</div> : <div className="space-y-2"><Badge variant="secondary">{statuses[run.status] ?? "답변 확인 중"}</Badge>{["failed", "interrupted"].includes(run.status) ? <p className="text-sm text-muted-foreground">답변을 완료하지 못했습니다. 질문을 다시 입력해 요청해주세요.</p> : null}</div>}
        </li>)}</ol>
        {!detail.runs.length ? <p className="text-sm text-muted-foreground">이 대화의 첫 질문을 남겨보세요.</p> : null}
        {active ? <div className="flex flex-wrap items-center gap-2"><p role="status" className="text-sm">{statuses[active.status]}. 화면을 닫아도 나중에 이어서 볼 수 있습니다.</p><Button size="content" variant="outline" disabled={pending} onClick={() => void change("cancel")}>답변 취소</Button></div> : null}
        <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); void change("send"); }}><div className="space-y-2"><Label htmlFor="agent-conversation-prompt">질문</Label><Textarea id="agent-conversation-prompt" value={draft} maxLength={4000} rows={3} className="field-sizing-fixed max-h-64 resize-y" disabled={pending || turnLimit} placeholder="오늘 무엇부터 하면 좋을까요?" onChange={(event) => setDrafts((current) => ({ ...current, [selectedId]: event.target.value }))} /><p className="text-xs text-muted-foreground">{draft.length}/4000자 · 대화당 최대 20번 질문할 수 있습니다.</p></div><Button size="content" type="submit" disabled={pending || !!active || turnLimit || !draft.trim()}>질문 보내기</Button></form>
        {turnLimit ? <p role="status" className="text-sm text-muted-foreground">이 대화의 질문 수가 가득 찼습니다. 새 대화에서 이어가세요.</p> : null}
      </>}
    </>}
    {error ? <p role="alert" className="break-words text-sm text-destructive">{error}</p> : null}{warnings.length ? <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">{warnings.map((warning, index) => <li key={index} className="break-words">{warning}</li>)}</ul> : null}
  </CardContent></Card>;
}
