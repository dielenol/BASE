"use client";

import { Checkbox } from "@/components/ui/checkbox";

import { useActionState } from "react";

import { ActionMessage } from "@learning/components/forms/action-message";
import { SubmitButton } from "@learning/components/forms/submit-button";
import { completeOnboardingAction } from "@learning/lib/actions/learning";
import { initialActionState } from "@learning/lib/actions/action-state";
import { onboardingChecks } from "@learning/lib/onboarding/guide";

export function OnboardingChecklistForm({ completed }: { completed: boolean }) {
  const [state, action] = useActionState(
    completeOnboardingAction,
    initialActionState,
  );

  if (completed) {
    return (
      <p className="rounded-lg border border-primary/25 bg-primary/8 p-4 text-sm text-primary">
        Week 0 준비가 완료되었습니다. 이 표시는 직접 남긴 완료 기록입니다. 위
        실습은 언제든 다시 펼쳐 볼 수 있고, 환경이 바뀌면 다시 확인하세요.
      </p>
    );
  }

  return (
    <form action={action} className="space-y-4">
      <fieldset className="space-y-3">
        <legend className="sr-only">Week 0 준비 체크리스트</legend>
        {onboardingChecks.map((check) => (
          <div
            key={check.name}
            className="space-y-2 rounded-lg border border-border bg-background/55 p-4 text-sm leading-6"
          >
            <label className="flex cursor-pointer items-start gap-3">
              <Checkbox
                name={check.name}
                required
                aria-describedby={`week0-evidence-${check.name}`}
                className="mt-1 accent-[var(--primary)]"
              />
              <span>{check.label}</span>
            </label>
            <p
              id={`week0-evidence-${check.name}`}
              className="pl-6 text-xs leading-6 text-muted-foreground"
            >
              {check.evidence}
            </p>
            <div className="flex flex-wrap gap-4 pl-6">
              {check.lessonIds.map((lessonId) => (
                <a
                  key={lessonId}
                  href={`#week0-${lessonId}`}
                  className="text-xs text-primary underline underline-offset-4"
                >
                  실습으로 돌아가기
                  {check.lessonIds.length > 1
                    ? ` (${lessonId === "environment" ? "도구 준비" : "앱 검사"})`
                    : ""}
                </a>
              ))}
            </div>
          </div>
        ))}
      </fieldset>
      <ActionMessage state={state} />
      <SubmitButton pendingLabel="준비 상태 저장 중">
        Week 0 완료 기록
      </SubmitButton>
    </form>
  );
}
