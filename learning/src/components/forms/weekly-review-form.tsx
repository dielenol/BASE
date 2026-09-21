"use client";

import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

import { useActionState, useId, useState, type ChangeEvent } from "react";

import { ActionMessage } from "@learning/components/forms/action-message";
import { SubmitButton } from "@learning/components/forms/submit-button";
import { usePreservedForm } from "@learning/components/forms/use-preserved-form";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { saveWeeklyReviewAction } from "@learning/lib/actions/learning";
import {
  initialActionState,
  type ActionState,
} from "@learning/lib/actions/action-state";

type ReviewDefaults = {
  wins: string;
  blockers: string;
  nextPlan: string;
  energyScore: number;
  updatedAt?: string;
};

export function WeeklyReviewForm({ defaults, weekStart, currentWeek }: { defaults?: ReviewDefaults; weekStart?: string; currentWeek?: string }) {
  const formRef = usePreservedForm();
  const [state, action, pending] = useActionState(
    saveWeeklyReviewAction,
    initialActionState,
  );
  return (
    <form ref={formRef} action={action} className="space-y-6">
      {weekStart ? <input type="hidden" name="weekStart" value={weekStart} /> : null}
      {defaults?.updatedAt ? <input type="hidden" name="baseUpdatedAt" value={defaults.updatedAt} /> : null}
      <WeeklyReviewFields
        key={JSON.stringify([
          defaults?.wins ?? "",
          defaults?.blockers ?? "",
          defaults?.nextPlan ?? "",
          defaults?.energyScore ?? 3,
        ])}
        defaults={defaults}
        state={state}
        pending={pending}
        current={!weekStart || weekStart === currentWeek}
      />
      <ActionMessage state={state} />
      <SubmitButton disabled={pending} pendingLabel="회고 저장 중">{!weekStart || weekStart === currentWeek ? "이번 주 회고 저장" : "선택한 주 회고 저장"}</SubmitButton>
    </form>
  );
}

function WeeklyReviewFields({
  defaults,
  state,
  pending,
  current,
}: {
  defaults?: ReviewDefaults;
  state: ActionState;
  pending: boolean;
  current: boolean;
}) {
  const id = useId();
  const [draft, setDraft] = useState(() => ({
    wins: defaults?.wins ?? "",
    blockers: defaults?.blockers ?? "",
    nextPlan: defaults?.nextPlan ?? "",
    energyScore: defaults?.energyScore ?? 3,
  }));

  function fieldProps(name: "wins" | "blockers" | "nextPlan") {
    return {
      name,
      id: `${id}-${name}`,
      value: draft[name],
      maxLength: 4000,
      errors: state.fieldErrors?.[name],
      readOnly: pending,
      onChange: (event: ChangeEvent<HTMLTextAreaElement>) => {
        const value = event.target.value;
        setDraft((current) => ({ ...current, [name]: value }));
      },
    };
  }

  const energyErrors = state.fieldErrors?.energyScore;

  return (
    <>
      <ReviewField
        label={current ? "이번 주에 남긴 증거" : "선택한 주에 남긴 증거"}
        {...fieldProps("wins")}
        placeholder="완료한 lesson, 구현, 테스트, 설명할 수 있게 된 것을 구체적으로 적으세요."
        minLength={20}
      />
      <ReviewField
        label="막힌 점과 원인"
        {...fieldProps("blockers")}
        placeholder="어디에서 멈췄고 무엇을 가정했는지 적으세요."
        minLength={10}
      />
      <ReviewField
        label="다음 주의 가장 작은 계획"
        {...fieldProps("nextPlan")}
        placeholder="학습 주제와 검증 가능한 산출물을 한 문장으로 정하세요."
        minLength={20}
      />
      <fieldset>
        <legend id={`${id}-energy-label`} className="text-sm font-medium">
          {current ? "이번 주 에너지" : "선택한 주 에너지"}
        </legend>
        <RadioGroup
          name="energyScore"
          value={String(draft.energyScore)}
          onValueChange={(value) =>
            setDraft((current) => ({ ...current, energyScore: Number(value) }))
          }
          disabled={pending}
          aria-labelledby={`${id}-energy-label`}
          aria-describedby={
            energyErrors?.length ? `${id}-energy-error` : undefined
          }
          className="mt-3 grid-cols-5 gap-2"
        >
          {[1, 2, 3, 4, 5].map((score) => (
            <label
              key={score}
              className="flex min-h-11 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-border px-1 py-2 text-sm has-checked:border-primary has-checked:bg-primary/10 has-checked:text-primary has-focus-visible:ring-3 has-focus-visible:ring-ring/50 has-disabled:opacity-50"
            >
              <RadioGroupItem value={String(score)} />
              <span>
                {score}
                <span className="sr-only">점</span>
              </span>
            </label>
          ))}
        </RadioGroup>
        <ReviewFieldErrors id={`${id}-energy-error`} errors={energyErrors} />
      </fieldset>
    </>
  );
}

function ReviewField({
  label,
  name,
  id,
  errors,
  ...props
}: {
  label: string;
  name: string;
  id: string;
  errors?: string[];
} & React.ComponentProps<typeof Textarea>) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Textarea
        id={id}
        name={name}
        rows={5}
        required
        aria-invalid={Boolean(errors?.length)}
        aria-describedby={errors?.length ? `${id}-error` : undefined}
        {...props}
      />
      <ReviewFieldErrors id={`${id}-error`} errors={errors} />
    </div>
  );
}

function ReviewFieldErrors({ id, errors }: { id: string; errors?: string[] }) {
  if (!errors?.length) return null;
  return (
    <p id={id} className="mt-2 text-xs text-destructive">
      {errors.join(" ")}
    </p>
  );
}
