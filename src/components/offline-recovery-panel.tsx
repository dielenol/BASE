"use client";

import { useTransition } from "react";
import { toast } from "sonner";

import { useInboxSync } from "@/components/inbox-sync-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";

export function OfflineRecoveryPanel() {
  const { pendingTasks, pendingCount, legacyTasks, storageError, retryTask, retryAll, discardTask, adoptLegacyTask, discardLegacyTask } = useInboxSync();
  const [pending, startTransition] = useTransition();
  function run(action: () => Promise<void>) {
    startTransition(async () => {
      try { await action(); }
      catch { toast.error("기기 저장소 작업을 완료하지 못했습니다. 다시 시도하세요."); }
    });
  }
  return <Card aria-busy={pending}>
    <CardHeader><CardTitle>오프라인 인박스 복구</CardTitle><CardDescription>현재 계정의 동기화 대기 {pendingCount}개 · 이 기기에 저장됩니다. 로그아웃해도 보존됩니다.</CardDescription></CardHeader>
    <CardContent className="space-y-4">
      {storageError && <p role="alert" className="text-sm text-destructive">{storageError}</p>}
      <Button disabled={pending} variant="outline" onClick={() => run(retryAll)}>대기 작업 다시 시도</Button>
      {pendingTasks.filter((task) => !task.serverId).map((task) => <div key={task.clientId} className="space-y-2 rounded-lg border p-3">
        <p className="break-words text-sm font-medium">{task.title}</p>
        <p role="status" className="text-xs text-muted-foreground">{task.state === "failed" ? "동기화 실패" : "동기화 대기"} · 시도 {task.attempts ?? 0}회{task.lastError ? ` · ${task.lastError}` : ""}{task.nextAttemptAt ? ` · 다음 시도 ${new Date(task.nextAttemptAt).toLocaleTimeString("ko-KR")}` : ""}</p>
        <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={pending || task.state === "syncing"} onClick={() => run(() => retryTask(task.clientId))}>다시 시도</Button><DiscardConfirmation disabled={pending || task.state === "syncing"} title={task.title} onDiscard={() => run(() => discardTask(task.clientId))} /></div>
      </div>)}
      {pendingCount === 0 && !storageError && <p className="text-sm text-muted-foreground">현재 계정에 동기화 대기 작업이 없습니다.</p>}
      {legacyTasks.length > 0 && <div className="space-y-3 border-t pt-4"><p className="text-sm font-medium">계정이 확인되지 않은 이전 작업 {legacyTasks.length}개</p><p className="text-xs leading-5 text-muted-foreground">이전 버전에서 저장한 작업입니다. 인박스에 이미 저장됐는지와 본인의 작업인지 확인한 뒤 현재 계정으로 가져오세요. 자동으로 전송하지 않습니다.</p>{legacyTasks.map((task) => <div key={task.id} className="space-y-2 rounded-lg border p-3"><p className="break-words text-sm">{task.payload.title}</p><div className="flex flex-wrap gap-2"><Button size="sm" disabled={pending} onClick={() => run(() => adoptLegacyTask(task.id))}>현재 계정으로 가져오기</Button><DiscardConfirmation disabled={pending} title={task.payload.title} onDiscard={() => run(() => discardLegacyTask(task.id))} /></div></div>)}</div>}
    </CardContent>
  </Card>;
}
function DiscardConfirmation({ disabled, title, onDiscard }: { disabled: boolean; title: string; onDiscard: () => void }) {
  return <AlertDialog><AlertDialogTrigger asChild><Button size="sm" variant="ghost" disabled={disabled}>기기에서 삭제</Button></AlertDialogTrigger><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>대기 작업을 삭제할까요?</AlertDialogTitle><AlertDialogDescription>“{title}”을 이 기기의 대기 목록에서 삭제합니다. 서버 저장 여부가 불확실하면 인박스를 먼저 확인하세요.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>취소</AlertDialogCancel><AlertDialogAction variant="destructive" onClick={onDiscard}>삭제</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>;
}
