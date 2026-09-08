"use client";

import { useActionState, useState } from "react";

import { ActionMessage } from "@learning/components/forms/action-message";
import { SubmitButton } from "@learning/components/forms/submit-button";
import { usePreservedForm } from "@learning/components/forms/use-preserved-form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  initialActionState,
  type ActionState,
} from "@learning/lib/actions/action-state";
import { saveCareerStoryAction } from "@learning/lib/actions/career";

export type CareerStoryValues = {
  situation: string;
  alternatives: string;
  decision: string;
  evidence: string;
  outcome: string;
  remainingRisk: string;
  sourceNote: string | null;
};

const fields = [
  {
    name: "situation",
    label: "1. 상황",
    hint: "무엇이 문제였고 어떻게 알아차렸는지. 재현 조건을 포함하세요.",
    rows: 3,
  },
  {
    name: "alternatives",
    label: "2. 검토한 대안",
    hint: "고려했다가 버린 선택지와 버린 이유. 비어 있으면 답변이 가장 약해지는 칸입니다.",
    rows: 3,
  },
  {
    name: "decision",
    label: "3. 선택과 근거",
    hint: "무엇을 골랐고 어떤 기준으로 골랐는지.",
    rows: 3,
  },
  {
    name: "evidence",
    label: "4. 증거",
    hint: "다시 확인할 수 있는 측정값·테스트 결과. 없으면 그 주장은 빼세요.",
    rows: 3,
  },
  {
    name: "outcome",
    label: "5. 결과",
    hint: "실제로 무엇이 달라졌는지.",
    rows: 3,
  },
  {
    name: "remainingRisk",
    label: "6. 남은 위험",
    hint: "아직 해결하지 못했거나 확인하지 못한 것. 비워 두지 마세요.",
    rows: 2,
  },
] as const;

export function CareerStoryForm({
  promptId,
  values,
}: {
  promptId: string;
  values?: CareerStoryValues;
}) {
  const formRef = usePreservedForm();
  const [state, action, pending] = useActionState(
    saveCareerStoryAction,
    initialActionState,
  );

  return (
    <form ref={formRef} action={action} className="space-y-5">
      <input type="hidden" name="promptId" value={promptId} />
      <CareerStoryFields
        key={JSON.stringify([
          promptId,
          ...fields.map((field) => values?.[field.name] ?? ""),
          values?.sourceNote ?? "",
        ])}
        promptId={promptId}
        values={values}
        state={state}
        pending={pending}
      />
      <ActionMessage state={state} />
      <SubmitButton pendingLabel="증거 카드 저장 중">
        증거 카드 저장
      </SubmitButton>
    </form>
  );
}

function CareerStoryFields({
  promptId,
  values,
  state,
  pending,
}: {
  promptId: string;
  values?: CareerStoryValues;
  state: ActionState;
  pending: boolean;
}) {
  const [draft, setDraft] = useState(() => ({
    situation: values?.situation ?? "",
    alternatives: values?.alternatives ?? "",
    decision: values?.decision ?? "",
    evidence: values?.evidence ?? "",
    outcome: values?.outcome ?? "",
    remainingRisk: values?.remainingRisk ?? "",
    sourceNote: values?.sourceNote ?? "",
  }));

  return (
    <>
      {fields.map((field) => (
        <div key={field.name} className="space-y-2">
          <Label htmlFor={`${promptId}-${field.name}`}>{field.label}</Label>
          <Textarea
            id={`${promptId}-${field.name}`}
            name={field.name}
            rows={field.rows}
            minLength={field.name === "remainingRisk" ? 10 : 20}
            maxLength={2000}
            value={draft[field.name]}
            onChange={(event) => {
              const value = event.target.value;
              setDraft((current) => ({ ...current, [field.name]: value }));
            }}
            readOnly={pending}
            aria-invalid={Boolean(state.fieldErrors?.[field.name]?.length)}
            aria-describedby={
              state.fieldErrors?.[field.name]?.length
                ? `${promptId}-${field.name}-error`
                : undefined
            }
            required
          />
          <StoryFieldErrors
            id={`${promptId}-${field.name}-error`}
            errors={state.fieldErrors?.[field.name]}
          />
          <p className="text-xs leading-5 text-muted-foreground">
            {field.hint}
          </p>
        </div>
      ))}

      <div className="space-y-2">
        <Label htmlFor={`${promptId}-sourceNote`}>출처 메모 (선택)</Label>
        <Input
          id={`${promptId}-sourceNote`}
          name="sourceNote"
          maxLength={500}
          placeholder="예: Week 10 제출, 2월 3주차 회고"
          value={draft.sourceNote}
          onChange={(event) => {
            const value = event.target.value;
            setDraft((current) => ({ ...current, sourceNote: value }));
          }}
          readOnly={pending}
          aria-invalid={Boolean(state.fieldErrors?.sourceNote?.length)}
          aria-describedby={
            state.fieldErrors?.sourceNote?.length
              ? `${promptId}-sourceNote-error`
              : undefined
          }
        />
        <StoryFieldErrors
          id={`${promptId}-sourceNote-error`}
          errors={state.fieldErrors?.sourceNote}
        />
      </div>
    </>
  );
}

function StoryFieldErrors({ id, errors }: { id: string; errors?: string[] }) {
  if (!errors?.length) return null;
  return (
    <p id={id} className="text-xs text-destructive">
      {errors.join(" ")}
    </p>
  );
}
