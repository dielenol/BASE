"use client";

import { useId, type Dispatch, type SetStateAction } from "react";

import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  competencyAssessmentSchema,
  evaluateAssessment,
  interviewScoreLabels,
  interviewSectionLabels,
  practicalCriterionLabels,
  type AssessmentKind,
} from "@learning/lib/curricula/assessment";

const limits = { interview: 40, coding: 60, practical: 180 };

export function emptyAssessmentDraft() {
  return {
    protocolUrl: "", attemptKey: "", elapsedMinutes: "", timeLimitMinutes: "60",
    requiredProblemIds: "", passedProblemIds: "",
    accuracy: "0", evidence: "0", alternatives: "0", communication: "0",
    checks: [] as string[],
  };
}

export type AssessmentDraft = ReturnType<typeof emptyAssessmentDraft>;

export function AssessmentFields({ kind, disabled, draft, setDraft }: {
  kind: AssessmentKind;
  disabled: boolean;
  draft: AssessmentDraft;
  setDraft: Dispatch<SetStateAction<AssessmentDraft>>;
}) {
  const id = useId();
  const checks = draft.checks;
  const hasInput = draft.protocolUrl || draft.attemptKey || draft.elapsedMinutes || checks.length ||
    draft.requiredProblemIds || draft.passedProblemIds || draft.timeLimitMinutes !== "60" ||
    Object.keys(interviewScoreLabels).some((key) => draft[key as keyof typeof interviewScoreLabels] !== "0");
  const splitIds = (value: string) => value.split(/[\s,]+/).filter(Boolean);
  const assessment = {
    version: 1, kind, protocolUrl: draft.protocolUrl, attemptKey: draft.attemptKey,
    elapsedMinutes: Number(draft.elapsedMinutes),
    ...(kind === "interview" ? {
      scores: Object.fromEntries(Object.keys(interviewScoreLabels).map((key) => [key, Number(draft[key as keyof typeof interviewScoreLabels])])),
      completedSections: checks,
    } : kind === "coding" ? {
      timeLimitMinutes: Number(draft.timeLimitMinutes),
      requiredProblemIds: splitIds(draft.requiredProblemIds), passedProblemIds: splitIds(draft.passedProblemIds),
      complexityExplained: checks.includes("complexity"), boundaryTestsPassed: checks.includes("boundary"),
    } : { verifiedCriteria: checks }),
  };
  const competencyId = kind === "interview" ? "competency-mock-interview" : kind === "coding" ? "competency-timed-coding-mock" : "competency-frontend-practical";
  const result = evaluateAssessment(competencyId, assessment);

  function field(name: Exclude<keyof AssessmentDraft, "checks">, label: string, options: { type?: string; min?: number; max?: number; placeholder?: string; maxLength?: number } = {}) {
    return <div className="space-y-2" key={name}>
      <Label htmlFor={`${id}-${name}`}>{label}</Label>
      <Input id={`${id}-${name}`} value={draft[name]} disabled={disabled}
        onChange={(event) => setDraft((current) => ({ ...current, [name]: event.target.value }))}
        {...options} />
    </div>;
  }
  function checkFields(labels: Record<string, string>) {
    return <div className="grid gap-2 sm:grid-cols-2">{Object.entries(labels).map(([key, label]) =>
      <label key={key} className="flex items-start gap-2 text-xs leading-5">
        <Checkbox checked={checks.includes(key)} disabled={disabled} onCheckedChange={(value) => setDraft((current) => ({ ...current, checks: value === true ? [...current.checks, key] : current.checks.filter((item) => item !== key) }))} />
        <span>{label}</span>
      </label>,
    )}</div>;
  }

  return <fieldset className="space-y-4 rounded-lg border border-border/80 p-3">
    <legend className="px-1 text-xs font-medium">연습 평가 기록 (자기보고)</legend>
    <p className="text-xs leading-5 text-muted-foreground">
      실행 전에 문제·허용 도구·시간·통과 기준을 개인 문서에 고정하고 링크를 남깁니다.
      앱은 실제 사전 작성이나 채점 정확성을 검증하지 않습니다. 입력값으로 연습 통과만 계산하며 채용 합격을 뜻하지 않습니다.
      미통과도 기록할 수 있고, 동일 시도 식별자는 여러 번 저장해도 반복 횟수 1회입니다.
    </p>
    <input type="hidden" name="assessment" value={hasInput ? JSON.stringify(assessment) : ""} />
    {field("protocolUrl", "사전 기준 문서 링크", { type: "url", maxLength: 2048, placeholder: "https://... (비식별 문서)" })}
    {field("attemptKey", "시도 식별자", { maxLength: 80, placeholder: "2026-09-09-first (새 실행마다 새 값)" })}
    {field("elapsedMinutes", "시험 종료까지 걸린 시간 (분)", { type: "number", min: 1, max: 1440, placeholder: String(limits[kind]) })}
    {kind === "interview" ? <>
      <p className="text-xs text-muted-foreground">40분 이내·네 영역 수행. 질문별 채점표에서 각 기준의 가장 낮은 점수(0~2)를 입력합니다. 합계 6/8 이상이면서 0점이 없어야 통과합니다.</p>
      <div className="grid gap-3 sm:grid-cols-2">{Object.entries(interviewScoreLabels).map(([key, label]) => field(key as keyof typeof interviewScoreLabels, `${label} 최저점 (0~2)`, { type: "number", min: 0, max: 2 }))}</div>
      {checkFields(interviewSectionLabels)}
    </> : kind === "coding" ? <>
      <p className="text-xs text-muted-foreground">사전에 정한 필수 문제를 모두 제한 시간 내 통과하고 복잡도·경계 검증까지 완료해야 통과합니다. 시간이 끝난 뒤 수정한 풀이를 시험 결과에 섞지 마세요.</p>
      {field("timeLimitMinutes", "사전에 정한 제한 시간 (분)", { type: "number", min: 10, max: 480 })}
      {field("requiredProblemIds", "사전에 정한 필수 문제 ID", { maxLength: 2020, placeholder: "problem-a, problem-b" })}
      {field("passedProblemIds", "시간 종료 때 통과한 문제 ID", { maxLength: 2020, placeholder: "없으면 비워 둠" })}
      {checkFields({ complexity: "각 필수 문제의 시간·공간 복잡도 설명", boundary: "각 필수 문제의 경계 테스트 통과" })}
    </> : <>
      <p className="text-xs text-muted-foreground">180분 이내에 아래 필수 7조건을 모두 직접 확인해야 통과합니다. 종료 후 보완은 다음 시도와 구분합니다.</p>
      {checkFields(practicalCriterionLabels)}
    </>}
    <p role="status" className="text-xs font-medium">{hasInput ? result.label : "평가 미입력 · 초안으로 보관 가능"}</p>
  </fieldset>;
}

export function AssessmentHistory({ competencyId, value }: { competencyId: string; value: unknown }) {
  const parsed = competencyAssessmentSchema.safeParse(value);
  if (!parsed.success) return <p className="mt-2 text-muted-foreground">구조화 평가 기록 없음 · 구기준 증거는 보존됩니다.</p>;
  const data = parsed.data;
  const detail = data.kind === "interview"
    ? `정확성 ${data.scores.accuracy} · 근거 ${data.scores.evidence} · 대안 ${data.scores.alternatives} · 전달 ${data.scores.communication} / 영역 ${new Set(data.completedSections).size}/4`
    : data.kind === "coding" ? `필수 ${data.requiredProblemIds.join(", ")} / 통과 ${data.passedProblemIds.join(", ") || "없음"} / 제한 ${data.timeLimitMinutes}분 / 복잡도 ${data.complexityExplained ? "확인" : "미확인"} · 경계 ${data.boundaryTestsPassed ? "확인" : "미확인"}`
      : `필수 조건 ${new Set(data.verifiedCriteria).size}/7`;
  return <div className="mt-2 space-y-1 text-xs">
    <p className="font-medium">{evaluateAssessment(competencyId, data).label}</p>
    <p>{data.attemptKey} · {data.elapsedMinutes}분 · {detail}</p>
    <a className="text-primary underline" href={data.protocolUrl} target="_blank" rel="noreferrer noopener">사전 기준 문서</a>
  </div>;
}
