"use client";

import { Bot, LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { FeedbackReport } from "@learning/lib/content/schemas";

export function FeedbackPanel({
  assignmentId,
  initialFeedback,
  readOnly = false,
}: {
  assignmentId: string;
  initialFeedback: FeedbackReport | null;
  readOnly?: boolean;
}) {
  const [feedback, setFeedback] = useState(initialFeedback);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const activeRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => activeRequest.current?.abort();
  }, [assignmentId]);

  async function requestFeedback() {
    if (readOnly || activeRequest.current) return;
    const controller = new AbortController();
    activeRequest.current = controller;
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/learning/ai/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assignmentId }),
        signal: controller.signal,
      });
      const data = (await response.json()) as {
        feedback?: FeedbackReport;
        error?: string;
      };
      if (controller.signal.aborted) return;
      if (!response.ok || !data.feedback)
        throw new Error(data.error ?? "피드백을 만들지 못했습니다.");
      setFeedback(data.feedback);
    } catch (cause) {
      if (controller.signal.aborted) return;
      setError(
        cause instanceof Error ? cause.message : "피드백을 만들지 못했습니다.",
      );
    } finally {
      if (activeRequest.current === controller) {
        activeRequest.current = null;
        if (!controller.signal.aborted) setPending(false);
      }
    }
  }

  if (!feedback) {
    if (readOnly) return <p className="text-sm text-muted-foreground">이 제출에는 저장된 AI 피드백이 없습니다.</p>;
    return (
      <div>
        <p className="text-sm leading-6 text-muted-foreground">
          저장한 제출 증거를 루브릭과 비교합니다. AI는 완료 상태를 바꾸지
          않습니다.
        </p>
        <Button
          type="button"
          onClick={requestFeedback}
          disabled={pending}
          className="mt-4"
        >
          <Bot />
          {pending ? "평가 중" : "AI 피드백 요청"}
          {pending ? <LoaderCircle className="animate-spin" /> : null}
        </Button>
        {error ? (
          <p role="alert" className="mt-3 text-xs text-destructive">
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <p className="text-sm leading-6 text-muted-foreground">
          {feedback.summary}
        </p>
        <Badge
          variant="outline"
          className={
            feedback.recommendation === "ready_for_human_verification"
              ? "border-primary/30 text-primary"
              : "border-amber-400/30 text-amber-800 dark:text-amber-300"
          }
        >
          {feedback.recommendation === "ready_for_human_verification"
            ? "사람 검증 준비"
            : "수정 제안"}
        </Badge>
      </div>
      <div className="space-y-3">
        {feedback.criteria.map((item) => (
          <div
            key={item.criterion}
            className="rounded-lg border border-border bg-background/50 p-4"
          >
            <div className="flex items-start justify-between gap-3">
              <p className="text-sm font-medium">{item.criterion}</p>
              <span className="font-mono text-xs text-primary">
                {item.score}/4
              </span>
            </div>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              <span className="text-foreground">근거 · </span>
              {item.evidence}
            </p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              <span className="text-foreground">개선 · </span>
              {item.improvement}
            </p>
          </div>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <FeedbackList title="강점" items={feedback.strengths} />
        <FeedbackList title="다음 행동" items={feedback.nextActions} />
      </div>
      {!readOnly ? <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={requestFeedback}
        disabled={pending}
      >
        {pending ? <LoaderCircle className="animate-spin" /> : <Bot />}피드백
        다시 받기
      </Button> : null}
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function FeedbackList({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <p className="text-xs font-medium">{title}</p>
      <ul className="mt-2 space-y-1.5 text-xs leading-5 text-muted-foreground">
        {items.map((item) => (
          <li key={item}>· {item}</li>
        ))}
      </ul>
    </div>
  );
}
