"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { requestJson, getClientRequestMessage } from "@/lib/client-request";
export function DeleteGoal({ goalId }: { goalId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return <AlertDialog><AlertDialogTrigger asChild><Button variant="ghost" disabled={pending}>목표 삭제</Button></AlertDialogTrigger>
    <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>목표를 삭제할까요?</AlertDialogTitle><AlertDialogDescription>목표 연결 정보만 삭제합니다. 연결한 프로젝트, 작업과 반복 일정은 유지됩니다.</AlertDialogDescription></AlertDialogHeader>
      <AlertDialogFooter><AlertDialogCancel disabled={pending}>취소</AlertDialogCancel><AlertDialogAction disabled={pending} onClick={() => startTransition(async () => {
        try { await requestJson(`/api/v1/goals/${goalId}`, { method: "DELETE" }); toast.success("목표를 삭제했습니다."); router.push("/goals"); router.refresh(); }
        catch (error) { toast.error(getClientRequestMessage(error)); }
      })}>삭제</AlertDialogAction></AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
}
