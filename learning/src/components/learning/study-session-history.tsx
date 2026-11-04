"use client";

import { Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useActionState, useState } from "react";
import { toast } from "sonner";

import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Pagination } from "@/components/ui/pagination";
import { ActionMessage } from "@learning/components/forms/action-message";
import { StudySessionForm, type StudySessionDefaults } from "@learning/components/forms/study-session-form";
import { SubmitButton } from "@learning/components/forms/submit-button";
import { deleteStudySessionAction } from "@learning/lib/actions/study-sessions";
import { initialActionState } from "@learning/lib/actions/action-state";
import { languageStudyActivityOptions, studyActivityLabel, studyActivityOptions } from "@learning/lib/domain/study-activity";
import { describeLanguageWeekLessonId } from "@learning/lib/languages/lesson-id";

type Session = StudySessionDefaults & { source: "manual" | "coding_test"; lessonId?: string | null };

export function StudySessionHistory({ rows, page, pageCount, total, today }: {
  rows: Session[]; page: number; pageCount: number; total: number; today: string;
}) {
  return (
    <Card id="study-history" aria-label="학습 기록 내역">
      <CardHeader><CardTitle role="heading" aria-level={2} className="text-base">학습 기록 내역</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">날짜와 시간을 바로잡거나 중복 기록을 삭제할 수 있습니다. 자동 기록을 바꿔도 코딩 풀이와 과제 증거는 유지됩니다.</p>
        {rows.length ? <div className="divide-y">{rows.map((session) => <StudySessionRow key={`${session.id}:${session.updatedAt}`} session={session} today={today} />)}</div> : <p className="py-5 text-center text-sm text-muted-foreground">아직 기록한 학습 시간이 없습니다.</p>}
        <Pagination page={page} pageCount={pageCount} total={total} label="학습 기록" hrefForPage={(value) => `/learning?sessionPage=${value}#study-history`} />
      </CardContent>
    </Card>
  );
}

function StudySessionRow({ session, today }: { session: Session; today: string }) {
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteState, deleteAction, pending] = useActionState(async (previous: typeof initialActionState, data: FormData) => {
    const result = await deleteStudySessionAction(previous, data);
    if (result.status === "success") { setDeleting(false); toast.success(result.message); }
    return result;
  }, initialActionState);
  const languageWeek = describeLanguageWeekLessonId(session.lessonId);
  const activityOptions = languageWeek ? languageStudyActivityOptions : studyActivityOptions;

  return (
    <article className="space-y-3 py-4" data-study-session-id={session.id}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-sm"><time dateTime={session.studiedOn}>{session.studiedOn}</time><span className="font-medium">{session.durationMinutes}분</span><span>{studyActivityLabel(session.activityType, activityOptions)}</span><Badge variant="outline">{session.source === "coding_test" ? "자동 · 코딩 풀이" : "수동 기록"}</Badge>{languageWeek ? <Badge asChild variant="secondary"><Link href={languageWeek.href}>{languageWeek.label}</Link></Badge> : null}</div>
          {session.note ? <p className="break-words text-sm text-muted-foreground">{session.note}</p> : null}
        </div>
        <div className="flex shrink-0 gap-1">
          <Dialog open={editing} onOpenChange={setEditing}>
            <DialogTrigger asChild><Button size="sm" variant="outline" aria-label={`${session.studiedOn} ${session.durationMinutes}분 기록 수정`}><Pencil />수정</Button></DialogTrigger>
            <DialogContent preventOutsideDismiss className="max-h-[90dvh] overflow-y-auto">
              <DialogHeader><DialogTitle>학습 기록 수정</DialogTitle><DialogDescription>실제 공부한 날짜와 시간으로 수정합니다. 풀이 증거는 바뀌지 않습니다.</DialogDescription></DialogHeader>
              <StudySessionForm today={today} defaults={session} activityOptions={activityOptions} onSaved={() => { setEditing(false); toast.success("학습 기록을 수정했습니다."); }} />
            </DialogContent>
          </Dialog>
          <AlertDialog open={deleting} onOpenChange={setDeleting}>
            <AlertDialogTrigger asChild><Button size="sm" variant="ghost" aria-label={`${session.studiedOn} ${session.durationMinutes}분 기록 삭제`}><Trash2 />삭제</Button></AlertDialogTrigger>
            <AlertDialogContent>
              <form action={deleteAction} className="space-y-4">
                <input type="hidden" name="sessionId" value={session.id} /><input type="hidden" name="baseUpdatedAt" value={session.updatedAt} />
                <AlertDialogHeader><AlertDialogTitle>이 학습 시간 기록을 삭제할까요?</AlertDialogTitle><AlertDialogDescription>{session.studiedOn}의 {session.durationMinutes}분이 학습 합계에서 제외됩니다. 코딩 풀이와 과제 증거는 유지됩니다.</AlertDialogDescription></AlertDialogHeader>
                <ActionMessage state={deleteState} />
                <AlertDialogFooter><AlertDialogCancel disabled={pending}>취소</AlertDialogCancel><SubmitButton variant="destructive" disabled={pending} pendingLabel="삭제 중">학습 기록 삭제</SubmitButton></AlertDialogFooter>
              </form>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>
    </article>
  );
}
