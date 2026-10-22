"use client";

import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Textarea } from "@/components/ui/textarea";
import type { AgentConversationController } from "./use-agent-conversation";

import { AgentAnswer, statuses } from "./agent-answer";

export function ConversationAgent({ controller, onNavigate }: { controller: AgentConversationController; onNavigate?: () => void }) {
  const { conversations, enabled, loaded, selectedId, detail, draft, pending, error, warnings, active, nextCursor, loadingMore, loadMoreConversations, loadOlder, refreshRun, choose, change, setDraft, retry } = controller;
  const messages = useRef<HTMLDivElement>(null);
  const latest = detail?.runs.at(-1);
  useEffect(() => {
    messages.current?.scrollTo?.({ top: messages.current.scrollHeight, behavior: "smooth" });
  }, [selectedId, latest?.id, latest?.status, latest?.progress?.revision]);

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
          <div className="shrink-0 space-y-1.5">
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-0 flex-1 space-y-1.5">
                <Label htmlFor="agent-conversation-select">대화</Label>
                <SearchableSelect id="agent-conversation-select" value={selectedId} disabled={pending || !conversations.length} onValueChange={choose} placeholder="새 대화를 시작하세요" options={conversations.map((item) => ({ value: item.id, label: `${item.title} · ${new Intl.DateTimeFormat("ko-KR", { dateStyle: "short", timeStyle: "short" }).format(new Date(item.createdAt))}` }))} />
              </div>
              <Button size="content" variant="outline" disabled={pending} onClick={() => void change("create")}>새 대화</Button>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">페이지를 이동해도 같은 대화의 이전 내용을 이어갑니다. 주제가 바뀌면 새 대화를 시작하세요.</p>
          </div>
          {nextCursor ? <Button size="content" variant="ghost" className="self-start" disabled={loadingMore} onClick={() => void loadMoreConversations()}>대화 목록 더 보기</Button> : null}
          <div ref={messages} className="min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-xl bg-muted/25 p-3" aria-label="대화 내용">
            {!selectedId ? <p className="text-sm leading-relaxed text-muted-foreground">아직 대화가 없습니다. 새 대화를 만들고 궁금한 내용을 적어주세요.</p> : !detail ? (
              error ? <Button size="content" variant="outline" onClick={retry}>선택한 대화 다시 불러오기</Button> : <p role="status" className="text-sm text-muted-foreground">선택한 대화를 불러오는 중…</p>
            ) : (
              <>
                {detail.olderCursor ? <Button size="content" variant="outline" className="mb-3" disabled={loadingMore} onClick={() => void loadOlder()}>이전 대화 더 보기</Button> : null}
                <ol aria-label="대화 메시지" className="space-y-5">
                  {detail.runs.map((run) => (
                    <li key={run.id} className="space-y-3">
                      <div className="ml-auto w-fit max-w-[92%] space-y-1 rounded-2xl rounded-tr-sm bg-primary px-3.5 py-3 text-primary-foreground">
                        <p className="text-xs font-medium opacity-75">내 질문</p>
                        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed [overflow-wrap:anywhere]">{run.prompt}</p>
                      </div>
                      <AgentAnswer run={run} refresh={() => refreshRun(run.id)} onNavigate={onNavigate} />
                    </li>
                  ))}
                </ol>
                {!detail.runs.length ? <p className="text-sm leading-relaxed text-muted-foreground">이 대화의 첫 질문을 남겨보세요. 다른 대화의 이전 내용은 포함되지 않습니다.</p> : null}
              </>
            )}
          </div>
          {detail ? (
            <div className="shrink-0 space-y-2 border-t pt-3">
              {active ? <div className="flex flex-wrap items-center gap-2"><p role="status" className="min-w-0 flex-1 text-xs leading-relaxed text-muted-foreground">{statuses[active.status]}. 화면을 닫아도 나중에 이어서 볼 수 있습니다.</p><Button size="content" variant="outline" disabled={pending} onClick={() => void change("cancel")}>답변 취소</Button></div> : null}
              <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); void change("send"); }}>
                <Label htmlFor="agent-conversation-prompt">질문</Label>
                <Textarea id="agent-conversation-prompt" value={draft} maxLength={4000} rows={3} className="field-sizing-fixed max-h-32 resize-y" disabled={pending} placeholder="무엇부터 하면 좋을까요?" onChange={(event) => setDraft(event.target.value)} />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-muted-foreground">{draft.length}/4000자</p>
                  <Button size="content" type="submit" disabled={pending || !!active || !draft.trim()}>질문 보내기</Button>
                </div>
              </form>
            </div>
          ) : null}
        </>
      )}
      {error ? <p role="alert" className="max-h-20 shrink-0 overflow-y-auto break-words text-sm text-destructive">{error}</p> : null}
      {warnings.length ? <ul className="max-h-20 shrink-0 list-disc space-y-1 overflow-y-auto pl-5 text-sm text-muted-foreground">{warnings.map((warning, index) => <li key={index} className="break-words">{warning}</li>)}</ul> : null}
    </div>
  );
}
