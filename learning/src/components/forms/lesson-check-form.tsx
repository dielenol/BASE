"use client";

import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

import { CheckCircle2, CircleAlert } from "lucide-react";
import { useActionState } from "react";

import { ActionMessage } from "@learning/components/forms/action-message";
import { SubmitButton } from "@learning/components/forms/submit-button";
import type { PublicLessonCheckQuestion } from "@learning/lib/content/check-questions";
import { submitLessonCheckAction } from "@learning/lib/actions/learning";
import { initialActionState } from "@learning/lib/actions/action-state";

export function LessonCheckForm({
  lessonId,
  questions,
  previousAttempt,
}: {
  lessonId: string;
  questions: readonly PublicLessonCheckQuestion[];
  previousAttempt?: { score: number; passed: boolean };
}) {
  const [state, action] = useActionState(
    submitLessonCheckAction,
    initialActionState,
  );

  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="lessonId" value={lessonId} />
      {previousAttempt ? (
        <p className="rounded-lg border border-border bg-background/60 px-4 py-3 text-xs text-muted-foreground">
          최근 결과: {previousAttempt.score}점 ·{" "}
          {previousAttempt.passed ? "통과" : "재학습 필요"}
        </p>
      ) : null}
      {questions.map((item, questionIndex) => {
        const result = state.lessonCheck?.feedback.find(
          (entry) => entry.questionId === item.id,
        );
        return (
          <fieldset key={item.id} className="space-y-3">
            <legend
              id={`check-${item.id}-legend`}
              className="text-sm font-medium leading-6"
            >
              {questionIndex + 1}. {item.prompt}
            </legend>
            <RadioGroup
              name={`answer:${item.id}`}
              required
              aria-labelledby={`check-${item.id}-legend`}
              className="gap-2"
            >
              {item.options.map((option) => (
                <label
                  key={option.id}
                  className="flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-background/55 px-4 py-3 text-sm hover:border-primary/30"
                >
                  <RadioGroupItem value={option.id} className="mt-1" />
                  <span>{option.label}</span>
                </label>
              ))}
            </RadioGroup>
            {result ? (
              <div
                className={`flex gap-2 rounded-lg p-3 text-xs leading-5 ${
                  result.correct
                    ? "bg-primary/8 text-primary"
                    : "bg-destructive/7 text-destructive"
                }`}
              >
                {result.correct ? (
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
                ) : (
                  <CircleAlert className="mt-0.5 size-4 shrink-0" />
                )}
                <p>
                  {result.correct
                    ? "정답입니다. "
                    : `정답: ${item.options.find((option) => option.id === result.correctOptionId)?.label ?? "선택지를 다시 확인해 주세요."} `}
                  {result.explanation}
                </p>
              </div>
            ) : null}
          </fieldset>
        );
      })}
      <ActionMessage state={state} />
      <SubmitButton pendingLabel="답안 검증 중">확인 문제 제출</SubmitButton>
    </form>
  );
}
