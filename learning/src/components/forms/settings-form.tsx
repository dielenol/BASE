"use client";

import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

import { useActionState } from "react";

import { ActionMessage } from "@learning/components/forms/action-message";
import { SubmitButton } from "@learning/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { setPrimaryCurriculumAction } from "@learning/lib/actions/curricula";
import { saveSettingsAction } from "@learning/lib/actions/learning";
import { initialActionState } from "@learning/lib/actions/action-state";
import { cn } from "@/lib/utils";

export type CurriculumSettingOption = {
  id: string;
  label: string;
  summary: string;
  pace: string;
};

export function SettingsForm({
  displayName,
  weeklyGoalMinutes,
  dailyAiLimit,
  primaryCurriculumId,
  curriculumOptions,
}: {
  displayName: string;
  weeklyGoalMinutes: number;
  dailyAiLimit: number;
  primaryCurriculumId: string;
  curriculumOptions: readonly CurriculumSettingOption[];
}) {
  const [settingsState, settingsAction] = useActionState(
    saveSettingsAction,
    initialActionState,
  );
  const [curriculumState, curriculumAction] = useActionState(
    setPrimaryCurriculumAction,
    initialActionState,
  );

  return (
    <div className="space-y-8">
      <form action={curriculumAction} className="space-y-5">
        <fieldset
          className="space-y-3"
          aria-describedby="primary-curriculum-help"
        >
          <legend id="primary-curriculum-label" className="text-sm font-medium">
            주력 커리큘럼
          </legend>
          <p
            id="primary-curriculum-help"
            className="text-xs leading-5 text-muted-foreground"
          >
            주력 루트는 추천 우선순위만 바꿉니다. 두 루트의 진도와 증거는
            유지됩니다.
          </p>
          <RadioGroup
            name="curriculumId"
            defaultValue={primaryCurriculumId}
            required
            aria-labelledby="primary-curriculum-label"
            aria-describedby="primary-curriculum-help"
            className="gap-3"
          >
            {curriculumOptions.map((option) => (
              <label
                key={option.id}
                className={cn(
                  "flex cursor-pointer gap-3 rounded-lg border border-border bg-background/45 p-4 transition-colors",
                  "has-checked:border-primary/45 has-checked:bg-primary/6",
                  "has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
                )}
              >
                <RadioGroupItem className="mt-1" value={option.id} />
                <span className="min-w-0">
                  <span className="block text-sm font-medium">
                    {option.label}
                  </span>
                  <span className="mt-1 block text-xs leading-5 text-muted-foreground">
                    {option.summary}
                  </span>
                  <span className="mt-2 block font-mono text-[10px] text-primary">
                    {option.pace}
                  </span>
                </span>
              </label>
            ))}
          </RadioGroup>
        </fieldset>
        <ActionMessage state={curriculumState} />
        <SubmitButton pendingLabel="주력 루트 변경 중">
          주력 루트 저장
        </SubmitButton>
      </form>

      <div className="h-px bg-border" />

      <form action={settingsAction} className="space-y-6">
        <SettingField
          label="표시 이름"
          description="대시보드에서 사용할 이름입니다."
          name="displayName"
          defaultValue={displayName}
          minLength={1}
          maxLength={60}
          required
        />
        <SettingField
          label="주간 목표 (분)"
          description="권장 시작값은 15시간, 900분입니다."
          name="weeklyGoalMinutes"
          type="number"
          defaultValue={weeklyGoalMinutes}
          min={60}
          max={3000}
          required
        />
        <SettingField
          label="일일 AI 호출 한도"
          description="0으로 두면 기본 과제와 정적 힌트만 사용합니다."
          name="dailyAiLimit"
          type="number"
          defaultValue={dailyAiLimit}
          min={0}
          max={100}
          required
        />
        <ActionMessage state={settingsState} />
        <SubmitButton pendingLabel="설정 저장 중">개인 설정 저장</SubmitButton>
      </form>
    </div>
  );
}

function SettingField({
  label,
  description,
  name,
  ...props
}: { label: string; description: string; name: string } & React.ComponentProps<
  typeof Input
>) {
  return (
    <div className="space-y-2">
      <div>
        <Label htmlFor={name}>{label}</Label>
        <p className="mt-1 text-xs text-muted-foreground">{description}</p>
      </div>
      <Input id={name} name={name} {...props} />
    </div>
  );
}
