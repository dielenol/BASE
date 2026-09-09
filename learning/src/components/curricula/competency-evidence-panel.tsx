"use client";

import { Checkbox } from "@/components/ui/checkbox";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { ExternalLink, ShieldAlert, Trash2 } from "lucide-react";
import { useActionState, useId, useState } from "react";

import { ActionMessage } from "@learning/components/forms/action-message";
import { SubmitButton } from "@learning/components/forms/submit-button";
import { usePreservedForm } from "@learning/components/forms/use-preserved-form";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  deleteCompetencyEvidenceAction,
  saveCompetencyEvidenceAction,
} from "@learning/lib/actions/curricula";
import { initialActionState } from "@learning/lib/actions/action-state";
import { assessmentKindForCompetency, type CompetencyAssessment } from "@learning/lib/curricula/assessment";

import { AssessmentFields, AssessmentHistory, emptyAssessmentDraft } from "./assessment-fields";

const depthRubrics = {
  1: "핵심 개념, 선택 이유와 대표 trade-off를 자기 말로 설명한다.",
  2: "참고 자료를 활용해 작동하는 최소 구현을 만든다.",
  3: "테스트·디버깅·성능·접근성·보안 점검으로 품질을 증명한다.",
  4: "대안을 비교해 설계하고 배포·관측·장애 대응과 개선을 수행한다.",
} as const;

export type CompetencyEvidenceHistoryItem = {
  id: string;
  criteriaVersion: number;
  demonstratedDepth: number;
  status: "submitted" | "self_verified";
  evidenceSummary: string;
  evidenceUrl: string | null;
  completedAtLabel: string;
  assessment?: CompetencyAssessment | null;
};

type CompetencyEvidencePanelProps = {
  curriculumId: string;
  competencyId: string;
  criteriaVersion: number;
  targetDepth: 1 | 2 | 3 | 4;
  rubric: string;
  evidencePrompt: string;
  history: readonly CompetencyEvidenceHistoryItem[];
  defaultOpen?: boolean;
};

export function CompetencyEvidencePanel(props: CompetencyEvidencePanelProps) {
  return (
    <EvidencePanel
      key={JSON.stringify([
        props.curriculumId,
        props.competencyId,
        props.criteriaVersion,
        props.targetDepth,
      ])}
      {...props}
    />
  );
}

function EvidencePanel({
  curriculumId,
  competencyId,
  criteriaVersion,
  targetDepth,
  rubric,
  evidencePrompt,
  history,
  defaultOpen = false,
}: CompetencyEvidencePanelProps) {
  const formRef = usePreservedForm();
  const [draft, setDraft] = useState(() => emptyEvidenceDraft(targetDepth));
  const [assessmentDraft, setAssessmentDraft] = useState(emptyAssessmentDraft);
  const assessmentKind = assessmentKindForCompetency(competencyId);
  const [state, action, pending] = useActionState(
    async (previous: typeof initialActionState, formData: FormData) => {
      const result = await saveCompetencyEvidenceAction(previous, formData);
      if (result.status === "success") {
        setDraft(emptyEvidenceDraft(targetDepth));
        setAssessmentDraft(emptyAssessmentDraft());
      }
      return result;
    },
    initialActionState,
  );
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();

  function validationProps(name: string) {
    return {
      "aria-invalid": Boolean(state.fieldErrors?.[name]?.length),
      "aria-describedby": state.fieldErrors?.[name]?.length
        ? `${id}-${name}-error`
        : undefined,
    };
  }

  return (
    <details
      className="rounded-lg border border-border/80 bg-background/45"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="cursor-pointer px-4 py-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
        자기검증 증거 기록{" "}
        <span className="ml-2 font-mono text-[10px] text-muted-foreground">
          {history.length}건
        </span>
      </summary>
      {open ? (
        <div className="space-y-5 border-t border-border/70 p-4">
          <div className="rounded-lg border border-amber-500/25 bg-amber-500/6 p-3 text-xs leading-5 text-muted-foreground">
            <p className="flex items-start gap-2">
              <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                회사명, 동료·추천인 식별정보, 연락처, 원문 JD·오퍼, 보상 수치,
                비공개 코드나 고객 데이터는 저장하지 마세요. 비식별 요약과
                본인이 관리하는 외부 문서 링크만 기록합니다.
              </span>
            </p>
          </div>

          <form ref={formRef} action={action} className="space-y-4">
            <input type="hidden" name="curriculumId" value={curriculumId} />
            <input type="hidden" name="competencyId" value={competencyId} />
            <input
              type="hidden"
              name="criteriaVersion"
              value={criteriaVersion}
            />

            <div className="space-y-2">
              <Label htmlFor={`${id}-depth`}>이번 증거가 보여 주는 깊이</Label>
              <input
                type="hidden"
                name="demonstratedDepth"
                value={draft.demonstratedDepth}
              />
              <Select
                value={draft.demonstratedDepth}
                onValueChange={(value) =>
                  setDraft((current) => ({
                    ...current,
                    demonstratedDepth: value,
                  }))
                }
                disabled={pending}
                required
              >
                <SelectTrigger
                  id={`${id}-depth`}
                  {...validationProps("demonstratedDepth")}
                  className="w-full"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">D1 · 설명</SelectItem>
                  <SelectItem value="2">D2 · 구현</SelectItem>
                  <SelectItem value="3">D3 · 검증</SelectItem>
                  <SelectItem value="4">D4 · 설계·운영</SelectItem>
                </SelectContent>
              </Select>
              <EvidenceFieldErrors
                id={`${id}-demonstratedDepth-error`}
                errors={state.fieldErrors?.demonstratedDepth}
              />
              <p className="text-xs text-muted-foreground">
                이 루트의 목표 깊이는 D{targetDepth}입니다. 반복 checkpoint는 각
                시도의 달라진 결과·회고를 남겨야 하며, 같은 상태·요약·링크의
                중복 기록은 저장되지 않습니다.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor={`${id}-summary`}>비식별 증거 요약</Label>
              <Textarea
                id={`${id}-summary`}
                name="evidenceSummary"
                rows={4}
                minLength={20}
                maxLength={2000}
                placeholder={evidencePrompt}
                value={draft.evidenceSummary}
                onChange={(event) => {
                  const value = event.target.value;
                  setDraft((current) => ({
                    ...current,
                    evidenceSummary: value,
                  }));
                }}
                readOnly={pending}
                {...validationProps("evidenceSummary")}
                required
              />
              <EvidenceFieldErrors
                id={`${id}-evidenceSummary-error`}
                errors={state.fieldErrors?.evidenceSummary}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor={`${id}-url`}>외부 증거 링크 (선택)</Label>
              <Input
                id={`${id}-url`}
                name="evidenceUrl"
                type="url"
                inputMode="url"
                maxLength={2048}
                placeholder="https://..."
                value={draft.evidenceUrl}
                onChange={(event) => {
                  const value = event.target.value;
                  setDraft((current) => ({ ...current, evidenceUrl: value }));
                }}
                readOnly={pending}
                {...validationProps("evidenceUrl")}
              />
              <EvidenceFieldErrors
                id={`${id}-evidenceUrl-error`}
                errors={state.fieldErrors?.evidenceUrl}
              />
              <p className="text-xs text-muted-foreground">
                <code>http://</code> 또는 <code>https://</code> 링크만
                허용합니다. 링크의 공개 범위와 접근 권한은 저장 전에 직접
                확인하세요.
              </p>
            </div>

            {assessmentKind ? <AssessmentFields kind={assessmentKind} disabled={pending} draft={assessmentDraft} setDraft={setAssessmentDraft} /> : null}

            <fieldset className="space-y-2 rounded-lg border border-border/80 p-3">
              <legend className="px-1 text-xs font-medium">
                깊이별 증거 체크
              </legend>
              <p className="text-xs leading-5 text-muted-foreground">
                자기검증으로 저장하려면 선택한 깊이까지의 기준을 모두 직접
                확인하세요. 초안은 체크 없이 제출할 수 있습니다.
              </p>
              <div className="space-y-2">
                {Object.entries(depthRubrics).map(([depth, description]) => (
                  <label
                    key={depth}
                    className="flex items-start gap-2 text-xs leading-5"
                  >
                    <Checkbox
                      className="mt-0.5 size-4 shrink-0 accent-primary"
                      name="depthCriteria"
                      value={depth}
                      checked={draft.depthCriteria.includes(depth)}
                      onCheckedChange={(value) => {
                        const checked = value === true;
                        setDraft((current) => ({
                          ...current,
                          depthCriteria: checked
                            ? [...current.depthCriteria, depth]
                            : current.depthCriteria.filter(
                                (item) => item !== depth,
                              ),
                        }));
                      }}
                      disabled={pending}
                      {...validationProps("depthCriteria")}
                    />
                    <span>
                      <span className="font-medium text-foreground">
                        D{depth}
                      </span>{" "}
                      <span className="text-muted-foreground">
                        {description}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
              <EvidenceFieldErrors
                id={`${id}-depthCriteria-error`}
                errors={state.fieldErrors?.depthCriteria}
              />
            </fieldset>

            <label className="flex items-start gap-3 rounded-lg border border-border/80 p-3 text-xs leading-5">
              <Checkbox
                className="mt-0.5 size-4 shrink-0 accent-primary"
                name="rubricConfirmed"
                value="on"
                checked={draft.rubricConfirmed}
                onCheckedChange={(value) => {
                  const checked = value === true;
                  setDraft((current) => ({
                    ...current,
                    rubricConfirmed: checked,
                  }));
                }}
                disabled={pending}
                {...validationProps("rubricConfirmed")}
              />
              <span>
                <span className="block font-medium text-foreground">
                  자기검증 루브릭을 확인했습니다.
                </span>
                <span className="mt-1 block text-muted-foreground">
                  {rubric} 체크하면 “자기검증” 상태로 저장되며, 선택한 깊이까지
                  모든 체크가 있고 현재 기준·목표 깊이를 충족해야 필수 증거
                  충족률에 반영됩니다. 체크하지 않으면 “제출됨” 기록으로만
                  남습니다.
                  {assessmentKind ? " 이 연습은 구조화 평가 기록이 필요하며 미통과 시도만으로 완료되지 않습니다. 자기검증 체크는 결과를 직접 확인했다는 뜻으로, 연습 통과 여부는 별도로 계산합니다." : null}
                </span>
              </span>
            </label>
            <EvidenceFieldErrors
              id={`${id}-rubricConfirmed-error`}
              errors={state.fieldErrors?.rubricConfirmed}
            />

            <ActionMessage state={state} />
            <SubmitButton disabled={pending} pendingLabel="증거 저장 중">
              증거 시도 저장
            </SubmitButton>
          </form>

          {history.length > 0 ? (
            <div className="space-y-3" aria-label="이 역량의 증거 이력">
              <p className="text-xs font-medium">증거 이력</p>
              {history.map((item) => (
                <EvidenceHistoryRow
                  key={item.id}
                  item={item}
                  curriculumId={curriculumId}
                  currentCriteriaVersion={criteriaVersion}
                  competencyId={competencyId}
                />
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              아직 저장된 증거 시도가 없습니다.
            </p>
          )}
        </div>
      ) : null}
    </details>
  );
}

function emptyEvidenceDraft(targetDepth: number) {
  return {
    demonstratedDepth: String(targetDepth),
    evidenceSummary: "",
    evidenceUrl: "",
    depthCriteria: [] as string[],
    rubricConfirmed: false,
  };
}

function EvidenceFieldErrors({
  id,
  errors,
}: {
  id: string;
  errors?: string[];
}) {
  if (!errors?.length) return null;
  return (
    <p id={id} className="text-xs text-destructive">
      {errors.join(" ")}
    </p>
  );
}

function EvidenceHistoryRow({
  item,
  curriculumId,
  currentCriteriaVersion,
  competencyId,
}: {
  item: CompetencyEvidenceHistoryItem;
  curriculumId: string;
  currentCriteriaVersion: number;
  competencyId: string;
}) {
  const outdated = item.criteriaVersion !== currentCriteriaVersion;

  return (
    <div className="rounded-lg border border-border/75 p-3 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <Badge
          variant={item.status === "self_verified" ? "default" : "outline"}
          className="text-[10px]"
        >
          {item.status === "self_verified" ? "자기검증" : "제출됨"}
        </Badge>
        <Badge variant="secondary" className="text-[10px]">
          D{item.demonstratedDepth}
        </Badge>
        {outdated ? (
          <Badge variant="destructive" className="text-[10px]">
            기준 재검토 필요
          </Badge>
        ) : null}
        <span className="ml-auto text-muted-foreground">
          {item.completedAtLabel}
        </span>
      </div>
      <p className="mt-2 whitespace-pre-wrap leading-5 text-muted-foreground">
        {item.evidenceSummary}
      </p>
      {assessmentKindForCompetency(competencyId) ? <AssessmentHistory competencyId={competencyId} value={item.assessment} /> : null}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        {item.evidenceUrl ? (
          <a
            href={item.evidenceUrl}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex items-center gap-1 text-primary hover:underline"
          >
            외부 증거 열기 <ExternalLink className="size-3" />
          </a>
        ) : (
          <span className="text-muted-foreground">외부 링크 없음</span>
        )}
        <DeleteEvidenceForm evidenceId={item.id} curriculumId={curriculumId} />
      </div>
    </div>
  );
}

function DeleteEvidenceForm({
  evidenceId,
  curriculumId,
}: {
  evidenceId: string;
  curriculumId: string;
}) {
  const [state, action] = useActionState(
    deleteCompetencyEvidenceAction,
    initialActionState,
  );

  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="evidenceId" value={evidenceId} />
      <input type="hidden" name="curriculumId" value={curriculumId} />
      {state.status === "error" ? (
        <span role="alert" className="text-destructive">
          {state.message}
        </span>
      ) : null}
      <SubmitButton
        size="xs"
        variant="destructive"
        className="text-red-700 dark:text-red-400"
        aria-label="이 증거 삭제 (복구할 수 없음)"
        title="삭제한 증거는 복구할 수 없습니다."
        pendingLabel="삭제 중"
      >
        <Trash2 /> 삭제
      </SubmitButton>
    </form>
  );
}
