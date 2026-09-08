"use client";

import {
  useActionState,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from "react";

import { ActionMessage } from "@learning/components/forms/action-message";
import { SubmitButton } from "@learning/components/forms/submit-button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { saveSubmissionAction } from "@learning/lib/actions/learning";
import { initialActionState } from "@learning/lib/actions/action-state";

const emptyDraft = {
  repositoryUrl: "",
  commitUrl: "",
  pullRequestUrl: "",
  implementationSummary: "",
  codeExcerpt: "",
  testEvidence: "",
  reflection: "",
};

export function SubmissionForm({
  assignmentId,
  idempotencyKey,
  criteria,
}: {
  assignmentId: string;
  idempotencyKey: string;
  criteria: string[];
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [draft, setDraft] = useState(emptyDraft);
  const [checkedCriteria, setCheckedCriteria] = useState<string[]>([]);

  useEffect(() => {
    const form = formRef.current;
    if (!form) return;
    // Radix resets controlled checkboxes via a native listener. React disables
    // synthetic events during its automatic form reset, so intercept it natively.
    const preserveDraft = (event: Event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    form.addEventListener("reset", preserveDraft, true);
    return () => form.removeEventListener("reset", preserveDraft, true);
  }, []);

  const [state, action, pending] = useActionState(
    async (previous: typeof initialActionState, formData: FormData) => {
      const result = await saveSubmissionAction(previous, formData);
      // React resets uncontrolled fields even when an action returns an error.
      // Keep the learner's evidence until the server confirms it was saved.
      if (result.status === "success") {
        setDraft(emptyDraft);
        setCheckedCriteria([]);
      }
      return result;
    },
    initialActionState,
  );

  function fieldProps(name: keyof typeof emptyDraft) {
    return {
      name,
      value: draft[name],
      errors: state.fieldErrors?.[name],
      readOnly: pending,
      onChange: (
        event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
      ) => {
        const value = event.target.value;
        setDraft((current) => ({ ...current, [name]: value }));
      },
    };
  }

  const criteriaErrors = state.fieldErrors?.criteriaChecks;

  return (
    <form ref={formRef} action={action} className="space-y-6">
      <input type="hidden" name="assignmentId" value={assignmentId} />
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <fieldset>
        <legend className="text-sm font-medium">합격 기준 자체 점검</legend>
        <p className="mt-1 text-xs text-muted-foreground">
          실제로 확인한 항목만 선택하세요. 최종 검증에는 모두 필요합니다.
        </p>
        <div className="mt-4 space-y-3">
          {criteria.map((criterion, index) => (
            <label
              key={criterion}
              className="flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-background/50 p-3 text-sm"
            >
              <Checkbox
                name="criteria"
                value={criterion}
                disabled={pending}
                checked={checkedCriteria.includes(criterion)}
                onCheckedChange={(checked) =>
                  setCheckedCriteria((current) =>
                    checked === true
                      ? [...current, criterion]
                      : current.filter((item) => item !== criterion),
                  )
                }
                aria-label={`합격 기준 ${index + 1}`}
                aria-invalid={Boolean(criteriaErrors?.length)}
                aria-describedby={
                  criteriaErrors?.length ? "criteriaChecks-error" : undefined
                }
              />
              <span className="leading-5">{criterion}</span>
            </label>
          ))}
        </div>
        <FieldErrors name="criteriaChecks" errors={criteriaErrors} />
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="GitHub 저장소 URL"
          {...fieldProps("repositoryUrl")}
          type="url"
          placeholder="https://github.com/owner/repo"
        />
        <Field
          label="Commit URL"
          {...fieldProps("commitUrl")}
          type="url"
          placeholder="https://github.com/owner/repo/commit/..."
        />
        <div className="sm:col-span-2">
          <Field
            label="PR URL (선택)"
            {...fieldProps("pullRequestUrl")}
            type="url"
            placeholder="https://github.com/owner/repo/pull/1"
          />
        </div>
      </div>

      <TextAreaField
        label="구현 요약"
        {...fieldProps("implementationSummary")}
        minLength={20}
        maxLength={4000}
        placeholder="어떤 의사결정을 했고 요구사항을 어떻게 만족했는지 적으세요."
      />
      <TextAreaField
        label="코드 또는 diff 발췌 (선택)"
        {...fieldProps("codeExcerpt")}
        maxLength={12000}
        placeholder="핵심 부분만 붙여 넣으세요. 비밀값은 포함하지 마세요."
        className="font-mono text-xs"
      />
      <TextAreaField
        label="테스트 증거"
        {...fieldProps("testEvidence")}
        minLength={10}
        maxLength={6000}
        placeholder="실행한 명령, 통과 결과, 수동 확인 내용을 재현 가능하게 적으세요."
      />
      <TextAreaField
        label="회고"
        {...fieldProps("reflection")}
        minLength={20}
        maxLength={4000}
        placeholder="막혔던 지점, 이해가 바뀐 부분, 다음에 다르게 할 점을 적으세요."
      />
      <ActionMessage state={state} />
      <SubmitButton pendingLabel="증거 저장 중">제출 증거 저장</SubmitButton>
    </form>
  );
}

function Field({
  label,
  name,
  errors,
  ...props
}: { label: string; name: string; errors?: string[] } & React.ComponentProps<
  typeof Input
>) {
  return (
    <div className="space-y-2">
      <Label htmlFor={name}>{label}</Label>
      <Input
        id={name}
        name={name}
        aria-invalid={Boolean(errors?.length)}
        aria-describedby={errors?.length ? `${name}-error` : undefined}
        {...props}
      />
      <FieldErrors name={name} errors={errors} />
    </div>
  );
}

function TextAreaField({
  label,
  name,
  className,
  errors,
  ...props
}: { label: string; name: string; errors?: string[] } & React.ComponentProps<
  typeof Textarea
>) {
  return (
    <div className="space-y-2">
      <Label htmlFor={name}>{label}</Label>
      <Textarea
        id={name}
        name={name}
        className={className}
        rows={5}
        required={Boolean(props.minLength)}
        aria-invalid={Boolean(errors?.length)}
        aria-describedby={errors?.length ? `${name}-error` : undefined}
        {...props}
      />
      <FieldErrors name={name} errors={errors} />
    </div>
  );
}

function FieldErrors({ name, errors }: { name: string; errors?: string[] }) {
  if (!errors?.length) return null;
  return (
    <p id={`${name}-error`} className="mt-2 text-xs text-destructive">
      {errors.join(" ")}
    </p>
  );
}
