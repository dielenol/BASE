"use client";

import { Lightbulb, LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const levelLabels = ["1 · 개념", "2 · 접근법", "3 · 의사코드"] as const;

export function HintPanel({ assignmentId }: { assignmentId: string }) {
  return <AssignmentHintPanel key={assignmentId} assignmentId={assignmentId} />;
}

function AssignmentHintPanel({ assignmentId }: { assignmentId: string }) {
  const [level, setLevel] = useState<1 | 2 | 3>(1);
  const [question, setQuestion] = useState("");
  const [hint, setHint] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const activeRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => activeRequest.current?.abort();
  }, []);

  async function requestHint() {
    if (activeRequest.current) return;
    const controller = new AbortController();
    activeRequest.current = controller;
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    const cancelReader = () => {
      void reader?.cancel().catch(() => {});
    };
    controller.signal.addEventListener("abort", cancelReader, { once: true });
    setPending(true);
    setHint("");
    setError("");
    try {
      const response = await fetch("/api/learning/ai/hints", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assignmentId,
          level,
          learnerQuestion: question,
        }),
        signal: controller.signal,
      });
      if (controller.signal.aborted) {
        await response.body?.cancel();
        return;
      }
      if (!response.ok) {
        const data = (await response.json()) as { error?: string };
        throw new Error(data.error ?? "힌트를 만들지 못했습니다.");
      }
      if (!response.body) throw new Error("힌트 응답이 비어 있습니다.");
      reader = response.body.getReader();
      const decoder = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (controller.signal.aborted) return;
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        if (chunk) setHint((current) => current + chunk);
      }
      const remaining = decoder.decode();
      if (remaining) setHint((current) => current + remaining);
    } catch (cause) {
      if (controller.signal.aborted) return;
      setError(
        cause instanceof Error ? cause.message : "힌트를 만들지 못했습니다.",
      );
    } finally {
      controller.signal.removeEventListener("abort", cancelReader);
      reader?.releaseLock();
      if (activeRequest.current === controller) {
        activeRequest.current = null;
        if (!controller.signal.aborted) setPending(false);
      }
    }
  }

  return (
    <div className="space-y-4" aria-busy={pending}>
      <div className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1">
        {levelLabels.map((label, index) => {
          const value = (index + 1) as 1 | 2 | 3;
          return (
            <Button
              variant="ghost"
              key={label}
              type="button"
              onClick={() => setLevel(value)}
              aria-pressed={level === value}
              disabled={pending}
              className={`h-auto sm:h-auto whitespace-normal rounded-md px-2 py-2 text-[11px] transition-colors ${level === value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
            >
              {label}
            </Button>
          );
        })}
      </div>
      <div className="space-y-2">
        <Label htmlFor="learnerQuestion">막힌 지점 (선택)</Label>
        <Textarea
          id="learnerQuestion"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          readOnly={pending}
          maxLength={1200}
          rows={3}
          placeholder="지금까지 시도한 것과 예상 결과를 적으면 더 나은 힌트를 받을 수 있습니다."
        />
      </div>
      <Button
        type="button"
        variant="outline"
        className="w-full"
        onClick={requestHint}
        disabled={pending}
      >
        {pending ? <LoaderCircle className="animate-spin" /> : <Lightbulb />}
        {pending ? "힌트 생성 중" : `${levelLabels[level - 1]} 힌트 보기`}
      </Button>
      {hint ? (
        <div
          aria-live="polite"
          className="whitespace-pre-wrap rounded-lg border border-primary/20 bg-primary/6 p-4 text-sm leading-6"
        >
          {hint}
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
      <p className="text-[11px] leading-5 text-muted-foreground">
        완성 코드는 명시적으로 요청하기 전까지 제공하지 않습니다. AI 출력은
        검증이 필요한 참고 자료입니다.
      </p>
    </div>
  );
}
