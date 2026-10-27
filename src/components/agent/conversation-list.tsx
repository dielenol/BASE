"use client";

import { useId, useRef, useState } from "react";
import { Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import type { AgentConversationController } from "./use-agent-conversation";

type Conversation = AgentConversationController["conversations"][number];
const timestamp = new Intl.DateTimeFormat("ko-KR", { dateStyle: "short", timeStyle: "short" });

export function ConversationList({ controller, onChoose }: { controller: AgentConversationController; onChoose: (id: string) => void }) {
  const { conversations, selectedId, pending, active, error, nextCursor, loadingMore, loadMoreConversations, removeConversation } = controller;
  const searchId = useId();
  const [query, setQuery] = useState("");
  const [target, setTarget] = useState<Conversation | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const deletingRef = useRef(false);
  const deleteTrigger = useRef<HTMLButtonElement | null>(null);
  const search = useRef<HTMLInputElement>(null);
  const rows = conversations.filter((item) => item.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const targetActive = !!target && target.id === selectedId && !!active;

  async function confirmDelete() {
    if (!target || deletingRef.current || pending || targetActive) return;
    deletingRef.current = true;
    setDeleting(true);
    setDeleteError("");
    try {
      if (await removeConversation(target.id)) setTarget(null);
      else setDeleteError("대화를 삭제하지 못했습니다. 잠시 후 다시 시도해주세요.");
    } catch {
      setDeleteError("대화를 삭제하지 못했습니다. 잠시 후 다시 시도해주세요.");
    } finally {
      deletingRef.current = false;
      setDeleting(false);
    }
  }

  return (
    <>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3" aria-label="대화 목록">
        <div className="shrink-0 space-y-1.5">
          <Label htmlFor={searchId}>대화 검색</Label>
          <Input ref={search} id={searchId} value={query} placeholder="대화 제목 검색" onChange={(event) => setQuery(event.target.value)} />
          <p className="text-xs text-muted-foreground">불러온 대화의 제목에서 검색합니다.</p>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {rows.length ? <ul className="space-y-1" aria-label="저장된 대화">
            {rows.map((item) => {
              const busy = item.id === selectedId && !!active;
              return <li key={item.id} className={`flex min-w-0 items-center gap-1 rounded-xl border ${item.id === selectedId ? "border-border bg-muted/60" : "border-transparent"}`}>
                <Button size="content" variant="ghost" className="min-w-0 flex-1 justify-start text-left" aria-label={`대화 열기: ${item.title}`} aria-current={item.id === selectedId ? "true" : undefined} disabled={pending} onClick={() => onChoose(item.id)}>
                  <span className="min-w-0 space-y-1">
                    <span className="block break-words text-sm [overflow-wrap:anywhere]">{item.title}</span>
                    <time className="block text-xs font-normal text-muted-foreground" dateTime={item.updatedAt}>{timestamp.format(new Date(item.updatedAt))}</time>
                  </span>
                </Button>
                <Button size="icon-sm" variant="ghost" className="mr-1 shrink-0 text-muted-foreground hover:text-destructive" aria-label={`대화 삭제: ${item.title}`} disabled={pending || busy} title={busy ? "답변 생성이 끝나거나 취소한 후 삭제할 수 있습니다." : "대화 삭제"} onClick={(event) => { deleteTrigger.current = event.currentTarget; setDeleteError(""); setTarget(item); }}><Trash2Icon aria-hidden="true" /></Button>
              </li>;
            })}
          </ul> : <p role="status" className="px-1 py-3 text-sm leading-relaxed text-muted-foreground">{conversations.length ? "검색한 대화가 없습니다." : "저장된 대화가 없습니다. 새 대화를 시작해보세요."}</p>}
        </div>
        {active ? <p className="shrink-0 text-xs leading-relaxed text-muted-foreground">답변 생성 중인 대화는 완료하거나 취소한 후 삭제할 수 있습니다.</p> : null}
        {nextCursor ? <Button size="content" variant="outline" className="shrink-0" disabled={loadingMore} onClick={() => void loadMoreConversations()}>대화 목록 더 보기</Button> : null}
      </div>
      <AlertDialog open={!!target} onOpenChange={(open) => { if (!open && !deletingRef.current) setTarget(null); }}>
        <AlertDialogContent onEscapeKeyDown={(event) => { if (deletingRef.current) event.preventDefault(); }} onCloseAutoFocus={(event) => { event.preventDefault(); if (deleteTrigger.current?.isConnected) deleteTrigger.current.focus(); else search.current?.focus(); }}>
          <AlertDialogHeader>
            <AlertDialogTitle>이 대화를 삭제할까요?</AlertDialogTitle>
            <AlertDialogDescription className="break-words [overflow-wrap:anywhere]">“{target?.title}”의 질문과 답변을 모두 삭제합니다. 삭제한 대화는 되돌릴 수 없습니다.</AlertDialogDescription>
          </AlertDialogHeader>
          {deleteError ? <p role="alert" className="text-sm text-destructive">{error || deleteError}</p> : null}
          {targetActive ? <p role="status" className="text-sm text-muted-foreground">답변 생성을 완료하거나 취소한 후 삭제해주세요.</p> : null}
          <AlertDialogFooter>
            <AlertDialogCancel size="content" disabled={deleting}>취소</AlertDialogCancel>
            <AlertDialogAction size="content" variant="destructive" disabled={deleting || pending || targetActive} onClick={(event) => { event.preventDefault(); void confirmDelete(); }}>{deleting ? "삭제 중…" : "대화 삭제"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
