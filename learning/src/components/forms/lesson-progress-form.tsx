"use client";

import { Check, Play } from "lucide-react";
import { useActionState } from "react";

import { ActionMessage } from "@learning/components/forms/action-message";
import { SubmitButton } from "@learning/components/forms/submit-button";
import { updateLessonProgressAction } from "@learning/lib/actions/learning";
import { initialActionState } from "@learning/lib/actions/action-state";

export function LessonProgressForm({
  lessonId,
  status,
  hasAssignment,
  checkPassed,
}: {
  lessonId: string;
  status: string;
  hasAssignment: boolean;
  checkPassed: boolean;
}) {
  const [state, action] = useActionState(
    updateLessonProgressAction,
    initialActionState,
  );

  if (status === "completed") {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-primary/25 bg-primary/8 px-4 py-3 text-sm text-primary">
        <Check className="size-4" /> 완료한 레슨입니다.
      </div>
    );
  }

  const target = status === "in_progress" ? "completed" : "in_progress";
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="lessonId" value={lessonId} />
      <input type="hidden" name="status" value={target} />
      <SubmitButton
        className="w-full"
        variant={target === "completed" ? "default" : "outline"}
      >
        {target === "completed" ? <Check /> : <Play />}
        {target === "completed" ? "레슨 완료" : "레슨 시작"}
      </SubmitButton>
      {hasAssignment && target === "completed" ? (
        <p className="text-xs leading-5 text-muted-foreground">
          이 레슨은 연결된 과제를 사람 검증까지 마쳐야 완료됩니다.
        </p>
      ) : null}
      {!checkPassed && target === "completed" ? (
        <p className="text-xs leading-5 text-muted-foreground">
          위 확인 문제 두 개를 모두 맞혀야 완료할 수 있습니다.
        </p>
      ) : null}
      <ActionMessage state={state} />
    </form>
  );
}
