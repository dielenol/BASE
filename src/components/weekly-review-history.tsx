"use client";

import { Edit3, Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import {
  WeeklyReviewReflectionTextFields,
  type WeeklyReviewReflectionValues,
} from "@/components/weekly-review-reflection-fields";
import { WeeklyReviewSnapshot } from "@/components/weekly-review-snapshot";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ClientRequestError,
  getClientRequestMessage,
  requestJson,
} from "@/lib/client-request";
import type { WeeklyReviewPayload } from "@/modules/reviews/types";

export function WeeklyReviewHistory({
  reviews,
  timeZone,
  onReviewUpdated,
}: {
  reviews: WeeklyReviewPayload[];
  timeZone: string;
  onReviewUpdated: (review: WeeklyReviewPayload) => void;
}) {
  const [editing, setEditing] = useState<WeeklyReviewPayload | null>(null);
  const [values, setValues] = useState<WeeklyReviewReflectionValues | null>(null);
  const [pending, setPending] = useState(false);
  const [conflict, setConflict] = useState(false);

  function openEditor(review: WeeklyReviewPayload) {
    setEditing(review);
    setValues(toReflectionValues(review));
    setConflict(false);
  }

  function closeEditor() {
    if (pending) return;
    setEditing(null);
    setValues(null);
    setConflict(false);
  }

  async function saveReview() {
    if (!editing || !values) return;
    setPending(true);
    try {
      const result = await requestJson<{ review: WeeklyReviewPayload }>(
        `/api/v1/reviews/${editing.id}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            wentWell: values.wentWell,
            blockers: values.blockers,
            baseUpdatedAt: editing.updatedAt,
          }),
        },
        "회고 문구를 수정하지 못했습니다.",
      );
      onReviewUpdated(result.review);
      setEditing(null);
      setValues(null);
      toast.success("회고 문구를 수정했습니다.");
    } catch (error) {
      if (error instanceof ClientRequestError && error.status === 409) {
        setConflict(true);
        toast.error("다른 곳에서 변경된 리뷰입니다. 새로고침이 필요합니다.");
      } else {
        toast.error(getClientRequestMessage(error, "회고 문구를 수정하지 못했습니다."));
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="space-y-4" aria-labelledby="review-history-title">
      <div>
        <h2 id="review-history-title" className="text-lg font-semibold">최근 리뷰</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          완료된 최근 12주의 지표는 당시 값 그대로 보존됩니다.
        </p>
      </div>
      {reviews.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            아직 완료된 주간 리뷰가 없습니다.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {reviews.map((review) => (
            <Card key={review.id} className="min-w-0" data-review-history-card>
              <CardHeader className="gap-2">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <CardTitle>{formatWeek(review.weekStart)}</CardTitle>
                    <CardDescription>
                      {review.completedAt ? formatCompletedAt(review.completedAt, timeZone) : "완료됨"}
                    </CardDescription>
                  </div>
                  <Badge variant="secondary">완료</Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {review.snapshot && <WeeklyReviewSnapshot snapshot={review.snapshot} />}
                <div className="space-y-2 rounded-xl bg-muted/50 p-4 text-sm">
                  <ReflectionSummary label="잘된 점" value={review.wentWell} />
                  <ReflectionSummary label="막힌 점" value={review.blockers} />
                  <div>
                    <p className="text-xs font-medium text-muted-foreground">집중 과제</p>
                    <ol className="mt-1 list-inside list-decimal space-y-1 break-words">
                      {review.focusItems.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}
                    </ol>
                  </div>
                </div>
                <Button type="button" variant="outline" className="min-h-10" onClick={() => openEditor(review)}>
                  <Edit3 /> 회고 문구 수정
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      <Dialog open={Boolean(editing)} onOpenChange={(open) => !open && closeEditor()}>
        <DialogContent preventOutsideDismiss className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{editing ? `${formatWeek(editing.weekStart)} 회고 수정` : "회고 수정"}</DialogTitle>
            <DialogDescription>
              잘된 점과 막힌 점만 수정됩니다. 집중 과제, 완료 시각과 지표 스냅샷은 바뀌지 않습니다.
            </DialogDescription>
          </DialogHeader>
          {values && (
            <div className="space-y-5">
              <WeeklyReviewReflectionTextFields
                values={values}
                onChange={setValues}
                idPrefix="history-review"
                disabled={pending || conflict}
              />
              {editing && (
                <div className="rounded-xl bg-muted/50 p-4 text-sm">
                  <p className="text-xs font-medium text-muted-foreground">완료 시 확정된 집중 과제</p>
                  <ol className="mt-2 list-inside list-decimal space-y-1 break-words">
                    {editing.focusItems.map((item, index) => (
                      <li key={`${index}-${item}`}>{item}</li>
                    ))}
                  </ol>
                </div>
              )}
            </div>
          )}
          {conflict && (
            <p role="alert" className="text-sm text-destructive">
              변경 충돌이 발생했습니다. 새로고침한 뒤 다시 수정해주세요.
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" className="min-h-10" onClick={closeEditor} disabled={pending}>
              취소
            </Button>
            {conflict ? (
              <Button type="button" className="min-h-10" onClick={() => window.location.reload()}>새로고침</Button>
            ) : (
              <Button
                type="button"
                className="min-h-10"
                onClick={saveReview}
                disabled={pending || !values}
              >
                {pending && <Loader2 className="animate-spin" />} 저장
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function toReflectionValues(review: WeeklyReviewPayload): WeeklyReviewReflectionValues {
  return {
    wentWell: review.wentWell,
    blockers: review.blockers,
  };
}

function ReflectionSummary({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 line-clamp-3 break-words whitespace-pre-wrap">{value || "기록 없음"}</p>
    </div>
  );
}

function formatWeek(weekStart: string) {
  return new Intl.DateTimeFormat("ko-KR", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${weekStart}T00:00:00Z`));
}

function formatCompletedAt(value: string, timeZone: string) {
  return `${new Intl.DateTimeFormat("ko-KR", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  }).format(new Date(value))} 완료`;
}
