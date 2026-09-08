"use client";

import { CirclePause, PlayCircle } from "lucide-react";
import { useActionState } from "react";

import { ActionMessage } from "@learning/components/forms/action-message";
import { SubmitButton } from "@learning/components/forms/submit-button";
import { Badge } from "@/components/ui/badge";
import { setCurriculumConditionActivationAction } from "@learning/lib/actions/curricula";
import { initialActionState } from "@learning/lib/actions/action-state";

export function ConditionalRequirementForm({
  curriculumId,
  requirementId,
  isActive,
}: {
  curriculumId: string;
  requirementId: string;
  isActive: boolean;
}) {
  const [state, action] = useActionState(
    setCurriculumConditionActivationAction,
    initialActionState,
  );

  return (
    <form
      action={action}
      aria-label={
        isActive ? "오퍼 판단 조건부 항목 해제" : "오퍼 판단 조건부 항목 활성화"
      }
      className="space-y-3 rounded-lg border border-primary/20 bg-primary/5 p-4"
    >
      <input type="hidden" name="curriculumId" value={curriculumId} />
      <input type="hidden" name="requirementId" value={requirementId} />
      <input
        type="hidden"
        name="desiredActive"
        value={isActive ? "false" : "true"}
      />

      <div className="flex flex-wrap items-center gap-2" aria-live="polite">
        <Badge variant={isActive ? "default" : "outline"}>
          {isActive ? "조건부 활성" : "조건부 비활성"}
        </Badge>
        <span className="text-xs text-muted-foreground">
          {isActive
            ? "현재 필수 증거 분모에 포함"
            : "현재 필수 증거 분모에서 제외"}
        </span>
      </div>

      <p className="text-xs leading-5 text-muted-foreground">
        {isActive
          ? "실제 오퍼 판단 상황이 진행 중입니다. 아래에서 판단 증거를 남길 수 있습니다."
          : "실제 오퍼가 발생한 뒤에만 이 항목을 활성화하세요. 활성화 전에는 증거 폼과 추천 행동이 열리지 않습니다."}
      </p>

      {isActive ? (
        <p className="text-xs leading-5 text-muted-foreground">
          상황 종료로 해제해도 이미 저장한 증거 이력은 삭제되지 않으며, 다시
          활성화하면 그대로 확인할 수 있습니다.
        </p>
      ) : null}

      <ActionMessage state={state} />
      <SubmitButton
        className="h-auto w-full whitespace-normal py-2 sm:w-auto"
        variant={isActive ? "outline" : "default"}
        pendingLabel={
          isActive ? "조건부 항목 해제 중" : "조건부 항목 활성화 중"
        }
        aria-label={
          isActive ? "상황 종료로 조건부 항목 해제" : "실제 오퍼 발생—판단 시작"
        }
      >
        {isActive ? (
          <CirclePause aria-hidden="true" />
        ) : (
          <PlayCircle aria-hidden="true" />
        )}
        {isActive ? "상황 종료로 조건부 항목 해제" : "실제 오퍼 발생—판단 시작"}
      </SubmitButton>
    </form>
  );
}
