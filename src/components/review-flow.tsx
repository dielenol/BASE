"use client";

import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  ExternalLink,
  Loader2,
  RefreshCw,
  Save,
  Trash2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { toast } from "sonner";

import { WeeklyReviewHistory } from "@/components/weekly-review-history";
import { WeeklyReviewReflectionFields } from "@/components/weekly-review-reflection-fields";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  ClientRequestError,
  getClientRequestMessage,
  requestJson,
} from "@/lib/client-request";
import { LatestSaveQueue } from "@/lib/latest-save-queue";
import { cn } from "@/lib/utils";
import { getProjectNextReviewAt } from "@/modules/tasks/domain";
import type { ProjectSummary } from "@/modules/tasks/types";
import type {
  WeeklyReviewDraftValues,
  WeeklyReviewPayload,
} from "@/modules/reviews/types";

type ReviewStep = {
  title: string;
  description: string;
  count: number;
  href: string;
};

type ReviewSaveState = "saved" | "dirty" | "saving" | "error" | "conflict";

type SaveSnapshot = {
  revision: number;
  values: WeeklyReviewDraftValues;
};

class ReviewSaveConflictError extends Error {}

export function ReviewFlow({
  steps,
  projects: initialProjects,
  initialReview,
  initialHistory,
  currentWeekStart,
  timeZone,
  insights,
  focusTaskOptions = [],
  completedCurrentWeek = false,
}: {
  steps: ReviewStep[];
  projects: ProjectSummary[];
  initialReview: WeeklyReviewPayload | null;
  initialHistory: WeeklyReviewPayload[];
  currentWeekStart: string;
  timeZone: string;
  insights: ReactNode;
  focusTaskOptions?: Array<{ id: string; title: string }>;
  completedCurrentWeek?: boolean;
}) {
  const initialValues = toDraftValues(initialReview);
  const [stepIndex, setStepIndex] = useState(initialValues.currentStep);
  const [values, setValues] = useState(initialValues);
  const [review, setReview] = useState(initialReview);
  const [history, setHistory] = useState(initialHistory);
  const [projects, setProjects] = useState(initialProjects);
  const [saveState, setSaveState] = useState<ReviewSaveState>("saved");
  const [completionError, setCompletionError] = useState<string | null>(null);
  const [completing, setCompleting] = useState(false);
  const [creatingFocus, setCreatingFocus] = useState(false);
  const creatingFocusRef = useRef(false);
  const [focusOptions, setFocusOptions] = useState(focusTaskOptions);
  const [discarding, setDiscarding] = useState(false);
  const [projectPending, startProjectTransition] = useTransition();
  const router = useRouter();

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queueRef = useRef<LatestSaveQueue<SaveSnapshot> | null>(null);
  const pendingSnapshotRef = useRef<SaveSnapshot | null>(null);
  const latestValuesRef = useRef(initialValues);
  const revisionRef = useRef(0);
  const reviewIdRef = useRef(initialReview?.id ?? null);
  const baseUpdatedAtRef = useRef(initialReview?.updatedAt ?? null);
  const saveStateRef = useRef<ReviewSaveState>("saved");
  const terminalConflictRef = useRef(false);

  const finalStep = {
    title: "회고 마무리",
    description: "이번 주 지표를 확인하고 회고와 다음 주 집중 과제를 남깁니다.",
    count: null,
    href: null,
  };
  const allSteps = [...steps, finalStep];
  const currentStep = allSteps[stepIndex] ?? allSteps[0];
  const currentProject = projects[0];
  const currentWeekCompleted = completedCurrentWeek || history.some((item) => item.weekStart === currentWeekStart);
  const isStaleDraft = Boolean(review && review.weekStart !== currentWeekStart);

  const updateSaveState = useCallback((next: ReviewSaveState) => {
    saveStateRef.current = next;
    setSaveState(next);
  }, []);

  const enqueuePendingSave = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const snapshot = pendingSnapshotRef.current;
    const queue = queueRef.current;
    if (!snapshot || !queue || terminalConflictRef.current) return;
    pendingSnapshotRef.current = null;
    queue.enqueue(snapshot);
  }, []);

  const flushPendingSave = useCallback(async () => {
    enqueuePendingSave();
    await queueRef.current?.flush();
    return saveStateRef.current !== "error" && saveStateRef.current !== "conflict";
  }, [enqueuePendingSave]);

  const retryPendingSave = useCallback(() => {
    if (terminalConflictRef.current) return;
    enqueuePendingSave();
    queueRef.current?.retry();
  }, [enqueuePendingSave]);

  useEffect(() => {
    let active = true;
    const queue = new LatestSaveQueue<SaveSnapshot>(async (snapshot) => {
      if (active) updateSaveState("saving");
      let result: { review: WeeklyReviewPayload };
      try {
        result = await requestJson<{ review: WeeklyReviewPayload }>(
          "/api/v1/reviews/draft",
          {
            method: "PUT",
            keepalive: true,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              ...snapshot.values,
              baseUpdatedAt: baseUpdatedAtRef.current,
            }),
          },
          "주간 리뷰 초안을 저장하지 못했습니다.",
        );
      } catch (error) {
        if (error instanceof ClientRequestError && error.status === 409) {
          throw new ReviewSaveConflictError();
        }
        throw error;
      }
      reviewIdRef.current = result.review.id;
      baseUpdatedAtRef.current = result.review.updatedAt;
      if (!active) return;
      setReview(result.review);
      updateSaveState(snapshot.revision === revisionRef.current ? "saved" : "dirty");
    }, (error) => {
      if (!active) return;
      if (error instanceof ReviewSaveConflictError) {
        terminalConflictRef.current = true;
        updateSaveState("conflict");
        toast.error("다른 곳에서 변경된 내용이 있어 자동 저장을 멈췄습니다.");
      } else {
        updateSaveState("error");
        toast.error(getClientRequestMessage(error, "주간 리뷰 초안을 저장하지 못했습니다."));
      }
    });
    queueRef.current = queue;
    enqueuePendingSave();
    return () => {
      active = false;
      if (timerRef.current) clearTimeout(timerRef.current);
      const pending = pendingSnapshotRef.current;
      pendingSnapshotRef.current = null;
      if (pending && !terminalConflictRef.current) queue.enqueue(pending);
      queueRef.current = null;
    };
  }, [enqueuePendingSave, updateSaveState]);

  useEffect(() => {
    const flushWhenHidden = () => {
      if (document.visibilityState === "hidden") enqueuePendingSave();
    };
    window.addEventListener("pagehide", enqueuePendingSave);
    document.addEventListener("visibilitychange", flushWhenHidden);
    return () => {
      window.removeEventListener("pagehide", enqueuePendingSave);
      document.removeEventListener("visibilitychange", flushWhenHidden);
    };
  }, [enqueuePendingSave]);

  useEffect(() => {
    const retryWhenOnline = () => {
      if (saveStateRef.current === "error" && !terminalConflictRef.current) {
        retryPendingSave();
      }
    };
    window.addEventListener("online", retryWhenOnline);
    return () => window.removeEventListener("online", retryWhenOnline);
  }, [retryPendingSave]);

  const updateDraft = useCallback((next: WeeklyReviewDraftValues, immediate = false) => {
    latestValuesRef.current = next;
    setValues(next);
    revisionRef.current += 1;
    pendingSnapshotRef.current = {
      revision: revisionRef.current,
      values: next,
    };
    setCompletionError(null);
    if (saveStateRef.current !== "error" && saveStateRef.current !== "conflict") {
      updateSaveState("dirty");
    }
    if (immediate) {
      enqueuePendingSave();
      return;
    }
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(enqueuePendingSave, 800);
  }, [enqueuePendingSave, updateSaveState]);

  function selectStep(index: number) {
    const nextIndex = Math.min(allSteps.length - 1, Math.max(0, index));
    setStepIndex(nextIndex);
    updateDraft({ ...latestValuesRef.current, currentStep: nextIndex }, true);
  }

  async function ensureDraftSaved() {
    if (!reviewIdRef.current && !pendingSnapshotRef.current) {
      updateDraft(latestValuesRef.current, true);
    }
    return flushPendingSave();
  }

  async function openReviewTarget(href: string) {
    if (!await ensureDraftSaved()) {
      toast.error("초안을 저장한 뒤 이동할 수 있습니다.");
      return;
    }
    router.push(href);
  }

  function completeProjectReview() {
    if (!currentProject) return;
    startProjectTransition(async () => {
      if (!await ensureDraftSaved()) return;
      try {
        await requestJson(`/api/v1/projects/${currentProject.id}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ reviewed: true }),
        }, "프로젝트 검토를 저장하지 못했습니다.");
        setProjects((current) => current.slice(1));
        toast.success("검토를 완료하고 다음 프로젝트로 이동했습니다.");
        router.refresh();
      } catch (error) {
        toast.error(getClientRequestMessage(error, "프로젝트 검토를 저장하지 못했습니다."));
      }
    });
  }

  async function discardDraft() {
    const reviewId = reviewIdRef.current;
    if (!reviewId) return;
    setDiscarding(true);
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    pendingSnapshotRef.current = null;
    await queueRef.current?.flush();
    queueRef.current?.clear();
    try {
      await requestJson(`/api/v1/reviews/${reviewId}`, {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ baseUpdatedAt: baseUpdatedAtRef.current }),
      }, "초안을 버리지 못했습니다.");
      resetDraftState();
      toast.success("지난 초안을 버렸습니다. 이번 주 리뷰를 시작할 수 있습니다.");
      router.refresh();
    } catch (error) {
      toast.error(getClientRequestMessage(error, "초안을 버리지 못했습니다."));
    } finally {
      setDiscarding(false);
    }
  }

  async function createFocusTask(index: number) {
    if (creatingFocusRef.current) return;
    creatingFocusRef.current = true; setCreatingFocus(true);
    try {
      if (!await ensureDraftSaved()) return;
      const result = await requestJson<{ review: WeeklyReviewPayload }>(`/api/v1/reviews/${reviewIdRef.current}/focus-tasks`, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ index, baseUpdatedAt: baseUpdatedAtRef.current }),
      });
      baseUpdatedAtRef.current = result.review.updatedAt;
      const next = toDraftValues(result.review);
      latestValuesRef.current = next; setValues(next); setReview(result.review);
      updateSaveState("saved");
      const id = next.focusTaskIds?.[index];
      if (id) setFocusOptions((options) => options.some((option) => option.id === id) ? options : [...options, { id, title: next.focusItems[index] }]);
      toast.success("집중 과제를 실행 작업으로 만들었습니다.");
    } catch (error) {
      if (error instanceof ClientRequestError && error.status === 409) { terminalConflictRef.current = true; updateSaveState("conflict"); }
      toast.error(getClientRequestMessage(error, "집중 과제 작업을 만들지 못했습니다."));
    } finally { creatingFocusRef.current = false; setCreatingFocus(false); }
  }

  async function completeReview() {
    if (latestValuesRef.current.focusItems.some((item) => !item.trim())) {
      setCompletionError("다음 주 집중 과제 3개를 모두 입력해주세요.");
      return;
    }
    setCompleting(true);
    setCompletionError(null);
    if (latestValuesRef.current.currentStep !== 5) {
      setStepIndex(5);
      updateDraft({ ...latestValuesRef.current, currentStep: 5 }, true);
    }
    if (!await ensureDraftSaved()) {
      setCompleting(false);
      return;
    }
    const reviewId = reviewIdRef.current;
    const baseUpdatedAt = baseUpdatedAtRef.current;
    if (!reviewId || !baseUpdatedAt) {
      setCompletionError("초안 저장 결과를 확인하지 못했습니다. 다시 시도해주세요.");
      setCompleting(false);
      return;
    }
    try {
      const result = await requestJson<{ review: WeeklyReviewPayload }>(
        `/api/v1/reviews/${reviewId}/complete`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            ...latestValuesRef.current,
            currentStep: 5,
            baseUpdatedAt,
          }),
        },
        "주간 지표를 확정하지 못했습니다. 초안은 보존되었습니다.",
      );
      queueRef.current?.clear();
      setHistory((current) => [
        result.review,
        ...current.filter((item) => item.id !== result.review.id),
      ].slice(0, 12));
      resetDraftState();
      toast.success("주간 리뷰를 완료했습니다.");
      router.refresh();
    } catch (error) {
      if (error instanceof ClientRequestError && error.status === 409) {
        terminalConflictRef.current = true;
        updateSaveState("conflict");
      }
      const message = getClientRequestMessage(
        error,
        "주간 지표를 확정하지 못했습니다. 초안은 보존되었습니다.",
      );
      setCompletionError(message);
      toast.error(message);
    } finally {
      setCompleting(false);
    }
  }

  function resetDraftState() {
    const empty = emptyDraftValues();
    reviewIdRef.current = null;
    baseUpdatedAtRef.current = null;
    pendingSnapshotRef.current = null;
    terminalConflictRef.current = false;
    latestValuesRef.current = empty;
    revisionRef.current = 0;
    setReview(null);
    setValues(empty);
    setStepIndex(0);
    updateSaveState("saved");
    setCompletionError(null);
  }

  function updateHistoryReview(updated: WeeklyReviewPayload) {
    setHistory((current) => current.map((item) => item.id === updated.id ? { ...item, ...updated, focusTasks: updated.focusTasks ?? item.focusTasks } : item));
  }

  const showFlow = Boolean(review) || !currentWeekCompleted;

  return (
    <div className="space-y-8">
      {isStaleDraft && review && (
        <Alert className="border-amber-300 bg-amber-50/50 dark:border-amber-900 dark:bg-amber-950/20">
          <AlertCircle />
          <AlertTitle>지난 리뷰 초안을 복원했습니다.</AlertTitle>
          <AlertDescription className="space-y-3">
            <p>{formatWeek(review.weekStart)} 초안입니다. 이어서 완료하면 해당 주 일요일까지만 계산합니다.</p>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button type="button" variant="outline" disabled={discarding || completing}>
                  <Trash2 /> 지난 초안 버리기
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>지난 리뷰 초안을 버릴까요?</AlertDialogTitle>
                  <AlertDialogDescription>
                    저장된 단계와 회고 문구가 삭제되며 되돌릴 수 없습니다. 삭제 후 이번 주 리뷰를 시작합니다.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>취소</AlertDialogCancel>
                  <AlertDialogAction variant="destructive" onClick={discardDraft}>
                    {discarding && <Loader2 className="animate-spin" />} 초안 버리기
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </AlertDescription>
        </Alert>
      )}

      {saveState === "error" && (
        <Alert variant="destructive" data-review-save-error>
          <AlertCircle />
          <AlertTitle>자동 저장하지 못했습니다.</AlertTitle>
          <AlertDescription className="space-y-3">
            <p>최신 입력은 화면에 유지되어 있습니다. 연결을 확인한 뒤 다시 시도해주세요.</p>
            <Button type="button" variant="outline" onClick={retryPendingSave}>
              <RefreshCw /> 재시도
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {saveState === "conflict" && (
        <Alert variant="destructive" data-review-save-conflict>
          <AlertCircle />
          <AlertTitle>변경 충돌로 자동 저장을 멈췄습니다.</AlertTitle>
          <AlertDescription className="space-y-3">
            <p>다른 화면의 내용을 조용히 덮어쓰지 않습니다. 새로고침해 최신 초안을 다시 불러오세요.</p>
            <Button type="button" variant="outline" onClick={() => window.location.reload()}>
              <RefreshCw /> 새로고침
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {!showFlow ? (
        <Card data-review-completed-current>
          <CardContent className="py-12 text-center">
            <Check className="mx-auto mb-3 size-9 text-emerald-600" />
            <p className="text-lg font-semibold">이번 주 리뷰를 완료했습니다.</p>
            <p className="mt-1 text-sm text-muted-foreground">
              아래 최근 리뷰에서 회고 문구를 다시 확인하거나 수정할 수 있습니다.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 xl:grid-cols-[280px_minmax(0,1fr)]">
          <Card data-review-steps className="order-2 h-fit xl:order-1">
            <CardHeader className="hidden xl:block">
              <CardTitle>검토 단계</CardTitle>
              <CardDescription className="flex items-center justify-between gap-3">
                <span>{stepIndex + 1}/{allSteps.length} 단계</span>
                <SaveStateLabel state={saveState} />
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Progress value={((stepIndex + 1) / allSteps.length) * 100} />
              <details className="xl:hidden">
                <summary className="cursor-pointer py-1 text-sm font-medium">
                  전체 {allSteps.length}단계 보기 · 현재 {stepIndex + 1}단계 · <SaveStateLabel state={saveState} />
                </summary>
                <div className="mt-3 space-y-2">
                  <ReviewStepButtons
                    steps={allSteps}
                    stepIndex={stepIndex}
                    onSelect={selectStep}
                    disabled={saveState === "conflict" || completing || discarding || creatingFocus}
                  />
                </div>
              </details>
              <div className="hidden space-y-2 xl:block">
                <ReviewStepButtons
                  steps={allSteps}
                  stepIndex={stepIndex}
                  onSelect={selectStep}
                  disabled={saveState === "conflict" || completing || discarding || creatingFocus}
                />
              </div>
            </CardContent>
          </Card>

          <Card data-review-current className="order-1 min-w-0 xl:order-2">
            <CardHeader>
              <Badge variant="outline" className="mb-2 w-fit">단계 {stepIndex + 1}</Badge>
              <CardTitle>{currentStep.title}</CardTitle>
              <CardDescription>{currentStep.description}</CardDescription>
            </CardHeader>
            <CardContent className="min-w-0 space-y-5">
              {stepIndex === 5 ? (
                <div className="space-y-6" data-review-final-step>
                  {insights}
                  <WeeklyReviewReflectionFields
                    values={values}
                    onChange={(next) => updateDraft(next)}
                    onBlur={() => void flushPendingSave()}
                    idPrefix="weekly-review"
                    disabled={saveState === "conflict" || completing || creatingFocus}
                    tasks={focusOptions}
                    onCreateTask={(index) => void createFocusTask(index)}
                  />
                  {completionError && (
                    <p role="alert" className="text-sm text-destructive">{completionError}</p>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/50 p-4">
                    <p className="text-sm text-muted-foreground">
                      완료하는 순간 위 지표를 변경 불가능한 스냅샷으로 보존합니다.
                    </p>
                    <Button
                      type="button"
                      className="min-h-10"
                      onClick={completeReview}
                      disabled={
                        (completing || creatingFocus)
                        || saveState === "conflict"
                        || values.focusItems.some((item) => !item.trim())
                      }
                      data-review-complete
                    >
                      {completing ? <Loader2 className="animate-spin" /> : <Check />}
                      리뷰 완료
                    </Button>
                  </div>
                </div>
              ) : currentStep.title === "프로젝트 점검" ? (
                currentProject ? (
                  <div>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="break-words text-lg font-semibold">{currentProject.name}</p>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {currentProject.areaName ?? "영역 없음"} · 열린 작업 {currentProject.openTaskCount}개
                        </p>
                      </div>
                      <Badge>{currentProject.status === "on_hold" ? "보류" : "진행"}</Badge>
                    </div>
                    <p className="mt-4 break-words text-sm leading-6 text-muted-foreground">
                      {currentProject.description || "완료 기준이 아직 없습니다. 상세에서 명확한 완료 기준과 다음 행동을 확인하세요."}
                    </p>
                    <div className="mt-4 grid gap-2 sm:grid-cols-2">
                      <ReviewDate label="마지막 검토" value={currentProject.lastReviewedAt ? formatDate(currentProject.lastReviewedAt, timeZone) : "검토 기록 없음"} />
                      <ReviewDate label="예정 검토일" value={formatDate(getProjectNextReviewAt(currentProject.lastReviewedAt, currentProject.reviewIntervalDays, currentProject.createdAt), timeZone)} />
                    </div>
                    <div className="mt-5 flex flex-wrap justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => void openReviewTarget(`/projects/${currentProject.id}`)}
                      >
                        상세 확인 <ExternalLink />
                      </Button>
                      <Button type="button" onClick={completeProjectReview} disabled={projectPending}>
                        {projectPending ? <Loader2 className="animate-spin" /> : <Check />}
                        검토 완료
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl bg-muted/50 p-12 text-center">
                    <Check className="mx-auto mb-3 size-8 text-emerald-600" />
                    <p className="font-medium">검토 예정 프로젝트를 모두 확인했습니다.</p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      마지막 검토일과 주기에 따라 다음 대상이 자동 계산됩니다.
                    </p>
                  </div>
                )
              ) : (
                <div className="rounded-xl bg-muted/50 p-10 text-center">
                  <p className="text-3xl font-semibold">{currentStep.count}</p>
                  <p className="mt-1 text-sm text-muted-foreground">확인할 항목</p>
                  <Button
                    type="button"
                    className="mt-5"
                    onClick={() => currentStep.href && void openReviewTarget(currentStep.href)}
                  >
                    대상 열기 <ExternalLink />
                  </Button>
                </div>
              )}

              <div className="flex items-center justify-between gap-3 border-t pt-4">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-10"
                  onClick={() => selectStep(stepIndex - 1)}
                  disabled={stepIndex === 0 || saveState === "conflict" || completing || creatingFocus}
                >
                  <ArrowLeft /> 이전
                </Button>
                <Button
                  type="button"
                  className="min-h-10"
                  onClick={() => selectStep(stepIndex + 1)}
                  disabled={stepIndex === allSteps.length - 1 || saveState === "conflict" || completing || creatingFocus}
                >
                  다음 <ArrowRight />
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      <WeeklyReviewHistory
        reviews={history}
        timeZone={timeZone}
        onReviewUpdated={updateHistoryReview}
      />
    </div>
  );
}

function ReviewStepButtons({
  steps,
  stepIndex,
  onSelect,
  disabled,
}: {
  steps: Array<{ title: string; count: number | null }>;
  stepIndex: number;
  onSelect: (index: number) => void;
  disabled: boolean;
}) {
  return steps.map((step, index) => (
    <Button
      key={step.title}
      type="button"
      variant="ghost"
      size="content"
      onClick={() => onSelect(index)}
      disabled={disabled}
      data-review-step-button={index + 1}
      aria-current={index === stepIndex ? "step" : undefined}
      className={cn(
        // The current step is a filled row like the sidebar's active item, not a box inside the card.
        "w-full justify-start gap-3 p-3 text-left",
        index === stepIndex ? "bg-muted hover:bg-muted dark:hover:bg-muted" : "hover:bg-muted/60 dark:hover:bg-muted/60",
      )}
    >
      <Badge variant={index === stepIndex ? "default" : "outline"}>{index + 1}</Badge>
      <span className="min-w-0 flex-1">
        <span className="block break-words text-sm font-medium">{step.title}</span>
        <span className="text-xs text-muted-foreground">
          {step.count === null ? "회고 작성" : `${step.count}개`}
        </span>
      </span>
      {step.count === 0 && <Check className="size-4 text-emerald-600" />}
    </Button>
  ));
}

function SaveStateLabel({ state }: { state: ReviewSaveState }) {
  const content = {
    saved: <><Save /> 저장됨</>,
    dirty: <><Save /> 저장 대기</>,
    saving: <><Loader2 className="animate-spin" /> 저장 중</>,
    error: <><AlertCircle /> 저장 실패</>,
    conflict: <><AlertCircle /> 충돌</>,
  }[state];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-xs [&_svg]:size-3",
        (state === "error" || state === "conflict") && "text-destructive",
      )}
      data-review-save-state={state}
    >
      {content}
    </span>
  );
}

function ReviewDate({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-muted p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-sm font-medium">{value}</p>
    </div>
  );
}

function emptyDraftValues(): WeeklyReviewDraftValues {
  return { currentStep: 0, wentWell: "", blockers: "", focusItems: ["", "", ""], focusTaskIds: [null, null, null] };
}

function toDraftValues(review: WeeklyReviewPayload | null): WeeklyReviewDraftValues {
  return review
    ? {
        currentStep: review.currentStep,
        wentWell: review.wentWell,
        blockers: review.blockers,
        focusItems: [...review.focusItems],
        focusTaskIds: [0, 1, 2].map((index) => review.focusTaskIds?.[index] ?? null),
      }
    : emptyDraftValues();
}

function formatDate(value: Date | string, timeZone: string) {
  return new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeZone }).format(new Date(value));
}

function formatWeek(weekStart: string) {
  return new Intl.DateTimeFormat("ko-KR", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${weekStart}T00:00:00Z`));
}
