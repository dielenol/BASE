"use client";

import { useActionState } from "react";

import { ActionMessage } from "@learning/components/forms/action-message";
import { SubmitButton } from "@learning/components/forms/submit-button";
import { setPrimaryCurriculumAction } from "@learning/lib/actions/curricula";
import { initialActionState } from "@learning/lib/actions/action-state";

export function PrimaryCurriculumForm({
  curriculumId,
  label,
}: {
  curriculumId: string;
  label: string;
}) {
  const [state, action] = useActionState(
    setPrimaryCurriculumAction,
    initialActionState,
  );

  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="curriculumId" value={curriculumId} />
      <SubmitButton
        className="w-full sm:w-auto"
        pendingLabel="주력 루트 변경 중"
      >
        {label}을 주력으로 설정
      </SubmitButton>
      <ActionMessage state={state} />
    </form>
  );
}
