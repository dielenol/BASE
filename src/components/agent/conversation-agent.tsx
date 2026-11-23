"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { AgentRunDto } from "@/modules/agent-runs/repository";
import type { AgentConversationController } from "./use-agent-conversation";

import { AgentAnswer, statuses } from "./agent-answer";
import { ConversationList } from "./conversation-list";

export function ConversationAgent({ controller, onNavigate, layout = "page", composerExtra, renderRunExtra, sendDisabled = false }: {
  controller: AgentConversationController;
  onNavigate?: () => void;
  layout?: "page" | "panel";
  composerExtra?: ReactNode;
  renderRunExtra?: (run: AgentRunDto) => ReactNode;
  sendDisabled?: boolean;
}) {
  const { conversations, enabled, loaded, selectedId, detail, draft, pending, error, warnings, active, observationStopped, loadingMore, loadOlder, refreshRun, choose, change, setDraft, retry, thinkingProjectId } = controller;
  const instanceId = useId();
  const containerId = thinkingProjectId ? `agent-thinking-${instanceId}` : "agent-conversation";
  const listId = `${containerId}-list`;
  const promptId = `${containerId}-prompt`;
  const canSend = !sendDisabled && !pending && !active && Boolean(draft.trim());
  const messages = useRef<HTMLDivElement>(null);
  const listToggle = useRef<HTMLButtonElement>(null);
  const [listOpen, setListOpen] = useState(false);
  const pageLayout = layout === "page";
  const selectedTitle = conversations.find((item) => item.id === selectedId)?.title ?? detail?.conversation.title ?? "새 대화를 시작하세요";
  function selectConversation(id: string) {
    choose(id);
    setListOpen(false);
    listToggle.current?.focus();
  }
  const latest = detail?.runs.at(-1);
  useEffect(() => {
    messages.current?.scrollTo?.({ top: messages.current.scrollHeight, behavior: "smooth" });
  }, [selectedId, latest?.id, latest?.status, latest?.progress?.revision]);

  return (
    <div id={containerId} className="@container/conversation flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-hidden">
      {!loaded ? (
        <div className="space-y-3 p-1">
          {!error ? <p role="status" className="text-sm text-muted-foreground">대화 목록을 불러오는 중…</p> : <Button size="content" variant="outline" onClick={retry}>대화 목록 다시 불러오기</Button>}
        </div>
      ) : !enabled ? (
        <p role="status" className="p-1 text-sm text-muted-foreground">대화 기능을 준비하고 있습니다. 설정에서 실행 연결을 확인해주세요.</p>
      ) : (
        <>
          <div className="shrink-0 space-y-2">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <Button ref={listToggle} size="content" variant="outline" className={pageLayout ? "@[48rem]/conversation:hidden" : undefined} aria-expanded={listOpen} aria-controls={listId} onClick={() => setListOpen((open) => !open)}>{listOpen ? "대화로 돌아가기" : "대화 목록"}</Button>
              <h2 data-testid="conversation-title" className="min-w-0 flex-1 break-words text-sm font-semibold [overflow-wrap:anywhere]">{selectedTitle}</h2>
              <Button size="content" variant="outline" disabled={pending} onClick={() => { setListOpen(false); void change("create"); }}>새 대화</Button>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">{thinkingProjectId ? "질문마다 확인한 원문 범위만 AI에 전달합니다. 이전 질문과 답변은 이 화면에서 다시 볼 수 있습니다." : "페이지를 이동해도 같은 대화의 이전 내용을 이어갑니다. 주제가 바뀌면 새 대화를 시작하세요."}</p>
          </div>
          <div className={`flex min-h-0 min-w-0 flex-1 gap-4 ${pageLayout ? "@[48rem]/conversation:grid @[48rem]/conversation:grid-cols-[minmax(12rem,17rem)_minmax(0,1fr)]" : ""}`}>
            <aside id={listId} className={`min-h-0 min-w-0 flex-1 flex-col ${listOpen ? "flex" : "hidden"} ${pageLayout ? "@[48rem]/conversation:flex @[48rem]/conversation:border-r @[48rem]/conversation:pr-4" : ""}`}>
              <ConversationList controller={controller} onChoose={selectConversation} />
            </aside>
            <div className={`min-h-0 min-w-0 flex-1 flex-col gap-3 ${listOpen ? "hidden" : "flex"} ${pageLayout ? "@[48rem]/conversation:flex" : ""}`}>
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
                          {renderRunExtra?.(run)}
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
                  {active && observationStopped ? <div className="space-y-2"><p role="status" className="text-xs leading-relaxed text-muted-foreground">자동 상태 확인을 잠시 멈췄습니다. 나중에 다시 확인해주세요.</p><Button size="content" variant="outline" disabled={pending} onClick={retry}>실행 상태 다시 확인</Button></div> : null}
                  {composerExtra ? <div className="max-h-[min(35dvh,20rem)] min-w-0 overflow-y-auto overscroll-contain p-1">{composerExtra}</div> : null}
                  <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); if (canSend) void change("send"); }}>
                    <Label htmlFor={promptId}>질문</Label>
                    <Textarea id={promptId} value={draft} maxLength={4000} rows={3} className="field-sizing-fixed max-h-32 resize-y" disabled={pending} placeholder={thinkingProjectId ? "이 원문에서 어떤 생각을 더 살펴볼까요?" : "무엇부터 하면 좋을까요?"} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => {
                      if (event.key !== "Enter" || (!event.metaKey && !event.ctrlKey)) return;
                      if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229 || event.repeat) return;
                      event.preventDefault();
                      if (canSend) event.currentTarget.form?.requestSubmit();
                    }} />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs text-muted-foreground">{draft.length}/4000자 · ⌘/Ctrl + Enter로 전송</p>
                      <Button size="content" type="submit" disabled={!canSend}>질문 보내기</Button>
                    </div>
                  </form>
                </div>
              ) : null}
            </div>
          </div>
        </>
      )}
      {error ? <p role="alert" className="max-h-20 shrink-0 overflow-y-auto break-words text-sm text-destructive">{error}</p> : null}
      {warnings.length ? <ul className="max-h-20 shrink-0 list-disc space-y-1 overflow-y-auto pl-5 text-sm text-muted-foreground">{warnings.map((warning, index) => <li key={index} className="break-words">{warning}</li>)}</ul> : null}
    </div>
  );
}
