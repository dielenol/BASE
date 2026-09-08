"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { LoaderCircle, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export function AiAssignmentButton({
  lessonSlug,
  initialRecentMistakes = "",
}: {
  lessonSlug: string;
  initialRecentMistakes?: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [difficulty, setDifficulty] = useState("standard");
  const [recentMistakes, setRecentMistakes] = useState(initialRecentMistakes);

  async function generate() {
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/learning/ai/assignments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lessonSlug,
          difficulty,
          recentMistakes,
        }),
      });
      const data = (await response.json()) as {
        assignmentId?: string;
        error?: string;
      };
      if (!response.ok || !data.assignmentId)
        throw new Error(data.error ?? "과제를 만들지 못했습니다.");
      router.push(`/learning/assignments/${data.assignmentId}`);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "과제를 만들지 못했습니다.",
      );
      setPending(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor="ai-assignment-difficulty" className="text-xs">
          난이도
        </Label>
        <Select
          value={difficulty}
          onValueChange={setDifficulty}
          disabled={pending}
        >
          <SelectTrigger id="ai-assignment-difficulty" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="foundation">기초 · 범위 축소</SelectItem>
            <SelectItem value="standard">표준 · 핵심 적용</SelectItem>
            <SelectItem value="stretch">도전 · 경계 조건 확장</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="ai-assignment-mistakes" className="text-xs">
          최근 막힌 점 (선택)
        </Label>
        <Textarea
          id="ai-assignment-mistakes"
          value={recentMistakes}
          onChange={(event) => setRecentMistakes(event.target.value)}
          maxLength={1200}
          rows={3}
          placeholder="오답이나 구현 중 막힌 지점을 적으세요."
          className="text-xs"
        />
      </div>
      <Button
        type="button"
        variant="outline"
        className="w-full"
        onClick={generate}
        disabled={pending}
      >
        {pending ? <LoaderCircle className="animate-spin" /> : <Sparkles />}
        {pending ? "검증하며 생성 중" : "AI 변형 과제 만들기"}
      </Button>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
