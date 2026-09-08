"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { useActionState, useId, useState, type ChangeEvent } from "react";

import { ActionMessage } from "@learning/components/forms/action-message";
import { SubmitButton } from "@learning/components/forms/submit-button";
import { usePreservedForm } from "@learning/components/forms/use-preserved-form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { saveCodingTestAttemptAction } from "@learning/lib/actions/coding-tests";
import {
  initialActionState,
  type ActionState,
} from "@learning/lib/actions/action-state";
import type { CodingTestResult } from "@learning/lib/coding-tests/schemas";

type PreviousAttempt = {
  result: CodingTestResult;
  language: string;
  durationMinutes: number;
  solutionUrl: string | null;
  approach: string;
  timeComplexity: string;
  spaceComplexity: string;
  testEvidence: string;
  reflection: string;
};

function createDraft(
  previous?: PreviousAttempt,
): Record<keyof PreviousAttempt, string> {
  return {
    result: previous?.result ?? "attempted",
    language: previous?.language ?? "typescript",
    durationMinutes: String(previous?.durationMinutes ?? 45),
    solutionUrl: previous?.solutionUrl ?? "",
    approach: previous?.approach ?? "",
    timeComplexity: previous?.timeComplexity ?? "",
    spaceComplexity: previous?.spaceComplexity ?? "",
    testEvidence: previous?.testEvidence ?? "",
    reflection: previous?.reflection ?? "",
  };
}

export function CodingTestAttemptForm({
  problemId,
  idempotencyKey,
  previousAttempt,
}: {
  problemId: string;
  idempotencyKey: string;
  previousAttempt?: PreviousAttempt;
}) {
  const formRef = usePreservedForm();
  const [state, action, pending] = useActionState(
    saveCodingTestAttemptAction,
    initialActionState,
  );

  return (
    <form ref={formRef} action={action} className="space-y-6">
      <input type="hidden" name="problemId" value={problemId} />
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <CodingTestAttemptFields
        key={JSON.stringify([problemId, createDraft(previousAttempt)])}
        previousAttempt={previousAttempt}
        state={state}
        pending={pending}
      />
      <ActionMessage state={state} />
      <SubmitButton pendingLabel="풀이 저장 중">풀이 증거 저장</SubmitButton>
    </form>
  );
}

function CodingTestAttemptFields({
  previousAttempt,
  state,
  pending,
}: {
  previousAttempt?: PreviousAttempt;
  state: ActionState;
  pending: boolean;
}) {
  const id = useId();
  const [draft, setDraft] = useState(() => createDraft(previousAttempt));

  function fieldProps(name: keyof PreviousAttempt) {
    const errors = state.fieldErrors?.[name];
    return {
      id: `${id}-${name}`,
      name,
      value: draft[name],
      onChange: (
        event: ChangeEvent<
          HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
        >,
      ) => {
        const value = event.target.value;
        setDraft((current) => ({ ...current, [name]: value }));
      },
      "aria-invalid": Boolean(errors?.length),
      "aria-describedby": errors?.length ? `${id}-${name}-error` : undefined,
    };
  }

  function fieldErrors(name: keyof PreviousAttempt) {
    const errors = state.fieldErrors?.[name];
    return errors?.length ? (
      <p id={`${id}-${name}-error`} className="text-xs text-destructive">
        {errors.join(" ")}
      </p>
    ) : null;
  }

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-2">
          <Label htmlFor={`${id}-result`}>풀이 결과</Label>
          <input type="hidden" name="result" value={draft.result} />
          <Select
            value={draft.result}
            onValueChange={(value) =>
              setDraft((current) => ({ ...current, result: value }))
            }
            disabled={pending}
          >
            <SelectTrigger
              id={`${id}-result`}
              aria-invalid={Boolean(state.fieldErrors?.result?.length)}
              aria-describedby={
                state.fieldErrors?.result?.length
                  ? `${id}-result-error`
                  : undefined
              }
              className="w-full"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="attempted">시도함</SelectItem>
              <SelectItem value="review_needed">복습 필요</SelectItem>
              <SelectItem value="solved">해결함</SelectItem>
            </SelectContent>
          </Select>
          {fieldErrors("result")}
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${id}-language`}>언어</Label>
          <input type="hidden" name="language" value={draft.language} />
          <Select
            value={draft.language}
            onValueChange={(value) =>
              setDraft((current) => ({ ...current, language: value }))
            }
            disabled={pending}
          >
            <SelectTrigger
              id={`${id}-language`}
              aria-invalid={Boolean(state.fieldErrors?.language?.length)}
              aria-describedby={
                state.fieldErrors?.language?.length
                  ? `${id}-language-error`
                  : undefined
              }
              className="w-full"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="typescript">TypeScript</SelectItem>
              <SelectItem value="javascript">JavaScript</SelectItem>
              <SelectItem value="python">Python</SelectItem>
              <SelectItem value="java">Java</SelectItem>
              <SelectItem value="kotlin">Kotlin</SelectItem>
              <SelectItem value="other">기타</SelectItem>
            </SelectContent>
          </Select>
          {fieldErrors("language")}
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${id}-durationMinutes`}>풀이 시간(분)</Label>
          <Input
            {...fieldProps("durationMinutes")}
            readOnly={pending}
            type="number"
            min={1}
            max={720}
            required
          />
          {fieldErrors("durationMinutes")}
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor={`${id}-solutionUrl`}>풀이 또는 제출 URL (선택)</Label>
        <Input
          {...fieldProps("solutionUrl")}
          readOnly={pending}
          type="url"
          inputMode="url"
          placeholder="https://github.com/... 또는 문제 플랫폼 제출 URL"
        />
        {fieldErrors("solutionUrl")}
        <p className="text-xs text-muted-foreground">
          브라우저에서 코드를 실행하지 않습니다. 로컬 저장소나 외부 플랫폼의
          HTTPS 링크만 기록합니다.
        </p>
      </div>

      <div className="space-y-2">
        <Label htmlFor={`${id}-approach`}>풀이 전략</Label>
        <Textarea
          {...fieldProps("approach")}
          readOnly={pending}
          rows={5}
          minLength={20}
          maxLength={4000}
          placeholder="입력·출력, 사용할 자료구조, 핵심 불변식과 풀이 순서를 적어 주세요."
          required
        />
        {fieldErrors("approach")}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`${id}-timeComplexity`}>시간 복잡도</Label>
          <Input
            {...fieldProps("timeComplexity")}
            readOnly={pending}
            placeholder="O(n log n)"
            required
          />
          {fieldErrors("timeComplexity")}
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${id}-spaceComplexity`}>공간 복잡도</Label>
          <Input
            {...fieldProps("spaceComplexity")}
            readOnly={pending}
            placeholder="O(n)"
            required
          />
          {fieldErrors("spaceComplexity")}
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor={`${id}-testEvidence`}>테스트 증거</Label>
        <Textarea
          {...fieldProps("testEvidence")}
          readOnly={pending}
          rows={5}
          minLength={20}
          maxLength={4000}
          placeholder="정상·경계·반례 입력과 실제 결과, 실행한 테스트 명령을 기록하세요."
          required
        />
        {fieldErrors("testEvidence")}
      </div>

      <div className="space-y-2">
        <Label htmlFor={`${id}-reflection`}>회고</Label>
        <Textarea
          {...fieldProps("reflection")}
          readOnly={pending}
          rows={4}
          minLength={20}
          maxLength={4000}
          placeholder="막힌 지점, 힌트를 본 단계, 다음 풀이에서 먼저 확인할 것을 적어 주세요."
          required
        />
        {fieldErrors("reflection")}
      </div>
    </>
  );
}
