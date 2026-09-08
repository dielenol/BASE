"use client";

import { CheckCircle2, RotateCcw } from "lucide-react";
import { useActionState } from "react";

import { ActionMessage } from "@learning/components/forms/action-message";
import { SubmitButton } from "@learning/components/forms/submit-button";
import {
  requestRevisionAction,
  verifyAssignmentAction,
} from "@learning/lib/actions/learning";
import { initialActionState } from "@learning/lib/actions/action-state";

export function VerificationActions({
  assignmentId,
}: {
  assignmentId: string;
}) {
  const [revisionState, revisionAction] = useActionState(
    requestRevisionAction,
    initialActionState,
  );
  const [verifyState, verifyAction] = useActionState(
    verifyAssignmentAction,
    initialActionState,
  );

  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <form action={revisionAction}>
          <input type="hidden" name="assignmentId" value={assignmentId} />
          <SubmitButton variant="outline" className="w-full">
            <RotateCcw /> 수정 필요
          </SubmitButton>
        </form>
        <form action={verifyAction}>
          <input type="hidden" name="assignmentId" value={assignmentId} />
          <SubmitButton className="w-full">
            <CheckCircle2 /> 직접 검증 완료
          </SubmitButton>
        </form>
      </div>
      <ActionMessage
        state={revisionState.status !== "idle" ? revisionState : verifyState}
      />
      <p className="text-[11px] leading-5 text-muted-foreground">
        ‘직접 검증 완료’는 AI 추천과 무관하게 모든 체크 항목과 테스트 증거를
        서버에서 다시 확인합니다.
      </p>
    </div>
  );
}
