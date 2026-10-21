"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Textarea } from "@/components/ui/textarea";
import type { AgentConversationController } from "./use-agent-conversation";

const statuses: Record<string, string> = { queued: "답변 대기 중", running: "답변을 준비하고 있어요", failed: "답변 실패", interrupted: "답변 중단", cancelled: "취소됨" };

export function ConversationAgent({ controller, onNavigate }: { controller: AgentConversationController; onNavigate?: () => void }) {
  const { conversations, enabled, loaded, selectedId, detail, draft, pending, error, warnings, active, turnLimit, choose, change, setDraft, retry } = controller;
  const messages = useRef<HTMLDivElement>(null);
  const latest = detail?.runs.at(-1);
  useEffect(() => {
    messages.current?.scrollTo?.({ top: messages.current.scrollHeight, behavior: "smooth" });
  }, [selectedId, latest?.id, latest?.status]);

  return (
    <div id="agent-conversation" className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-hidden">
      {!loaded ? (
        <div className="space-y-3 p-1">
          {!error ? <p role="status" className="text-sm text-muted-foreground">대화 목록을 불러오는 중…</p> : <Button size="content" variant="outline" onClick={retry}>대화 목록 다시 불러오기</Button>}
        </div>
      ) : !enabled ? (
        <p role="status" className="p-1 text-sm text-muted-foreground">대화 기능을 준비하고 있습니다. 설정에서 실행 연결을 확인해주세요.</p>
      ) : (
        <>
          <div className="flex shrink-0 flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1 space-y-1.5">
              <Label htmlFor="agent-conversation-select">대화</Label>
              <SearchableSelect id="agent-conversation-select" value={selectedId} disabled={pending || !conversations.length} onValueChange={choose} placeholder="새 대화를 시작하세요" options={conversations.map((item) => ({ value: item.id, label: `${item.title} · ${new Intl.DateTimeFormat("ko-KR", { dateStyle: "short", timeStyle: "short" }).format(new Date(item.createdAt))}` }))} />
            </div>
            <Button size="content" variant="outline" disabled={pending} onClick={() => void change("create")}>새 대화</Button>
          </div>
          <div ref={messages} className="min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-xl bg-muted/25 p-3" aria-label="대화 내용">
            {!selectedId ? <p className="text-sm leading-relaxed text-muted-foreground">아직 대화가 없습니다. 새 대화를 만들고 궁금한 내용을 적어주세요.</p> : !detail ? (
              error ? <Button size="content" variant="outline" onClick={retry}>선택한 대화 다시 불러오기</Button> : <p role="status" className="text-sm text-muted-foreground">선택한 대화를 불러오는 중…</p>
            ) : (
              <>
                <ol aria-label="대화 메시지" className="space-y-5">
                  {detail.runs.map((run) => (
                    <li key={run.id} className="space-y-3">
                      <div className="ml-auto w-fit max-w-[92%] space-y-1 rounded-2xl rounded-tr-sm bg-primary px-3.5 py-3 text-primary-foreground">
                        <p className="text-xs font-medium opacity-75">내 질문</p>
                        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed [overflow-wrap:anywhere]">{run.prompt}</p>
                      </div>
                      {run.status === "succeeded" && run.result ? (
                        <div className="mr-auto max-w-[96%] space-y-2 rounded-2xl rounded-tl-sm border bg-background p-3.5">
                          <p className="text-xs font-medium text-muted-foreground">BASE의 답변</p>
                          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed [overflow-wrap:anywhere]">{run.result.summary}</p>
                          {run.result.recommendations.map((item) => {
                            const task = run.context.tasks.find((row) => row.id === item.taskId);
                            return <div key={item.taskId} className="space-y-1 border-t pt-2"><Link href={task?.url ?? `/tasks?taskId=${item.taskId}`} onClick={onNavigate} className="break-words text-sm underline [overflow-wrap:anywhere]">{task?.title ?? "작업 원본 확인"}</Link><p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-muted-foreground">{item.reason}</p></div>;
                          })}
                          {run.result.safetyWarnings.map((warning, index) => <p key={index} className="break-words text-sm text-muted-foreground">{warning}</p>)}
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <Badge variant="secondary">{statuses[run.status] ?? "답변 확인 중"}</Badge>
                          {["failed", "interrupted"].includes(run.status) ? <p className="text-sm text-muted-foreground">답변을 완료하지 못했습니다. 질문을 다시 입력해 요청해주세요.</p> : null}
                        </div>
                      )}
                    </li>
                  ))}
                </ol>
                {!detail.runs.length ? <p className="text-sm text-muted-foreground">이 대화의 첫 질문을 남겨보세요.</p> : null}
              </>
            )}
          </div>
          {detail ? (
            <div className="shrink-0 space-y-2 border-t pt-3">
              {active ? <div className="flex flex-wrap items-center gap-2"><p role="status" className="min-w-0 flex-1 text-xs leading-relaxed text-muted-foreground">{statuses[active.status]}. 화면을 닫아도 나중에 이어서 볼 수 있습니다.</p><Button size="content" variant="outline" disabled={pending} onClick={() => void change("cancel")}>답변 취소</Button></div> : null}
              <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); void change("send"); }}>
                <Label htmlFor="agent-conversation-prompt">질문</Label>
                <Textarea id="agent-conversation-prompt" value={draft} maxLength={4000} rows={3} className="field-sizing-fixed max-h-32 resize-y" disabled={pending || turnLimit} placeholder="무엇부터 하면 좋을까요?" onChange={(event) => setDraft(event.target.value)} />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-muted-foreground">{draft.length}/4000자 · 질문 {detail.runs.length}/20</p>
                  <Button size="content" type="submit" disabled={pending || !!active || turnLimit || !draft.trim()}>질문 보내기</Button>
                </div>
              </form>
              {turnLimit ? <p role="status" className="text-xs text-muted-foreground">이 대화의 질문 수가 가득 찼습니다. 새 대화에서 이어가세요.</p> : null}
            </div>
          ) : null}
        </>
      )}
      {error ? <p role="alert" className="max-h-20 shrink-0 overflow-y-auto break-words text-sm text-destructive">{error}</p> : null}
      {warnings.length ? <ul className="max-h-20 shrink-0 list-disc space-y-1 overflow-y-auto pl-5 text-sm text-muted-foreground">{warnings.map((warning, index) => <li key={index} className="break-words">{warning}</li>)}</ul> : null}
    </div>
  );
}
