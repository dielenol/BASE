"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function LearningPlanForm({ lessonSlug, today }: { lessonSlug: string; today: string }) {
  const [plannedOn, setPlannedOn] = useState(today);
  const [minutes, setMinutes] = useState("40");
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string; taskId?: string } | null>(null);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true); setResult(null);
    try {
      const response = await fetch("/api/learning/plan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lessonSlug, plannedOn, durationMinutes: Number(minutes) }) });
      const body = await response.json();
      if (!response.ok) throw new Error("학습 계획을 저장하지 못했습니다. 날짜와 시간을 확인하고 다시 시도하세요.");
      if (typeof body.taskId !== "string") throw new Error("학습 계획 결과를 확인하지 못했습니다. 다시 시도하세요.");
      setResult({ ok: true, taskId: body.taskId, message: body.reused ? "이 수업의 같은 날짜 계획이 이미 있습니다. 할 일에서 시간을 조정할 수 있습니다." : "Life OS 할 일에 학습 계획을 추가했습니다." });
    } catch (error) {
      setResult({ ok: false, message: error instanceof Error ? error.message : "연결을 확인하고 다시 시도하세요." });
    } finally { setPending(false); }
  }
  return (
    <Card className="mt-8" aria-label="학습 시간 계획">
      <CardHeader><CardTitle className="text-base">이 수업을 Life OS에 계획하기</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">할 일에 공부할 날짜와 예상 시간을 넣습니다. 추가한 할 일은 Today나 캘린더에서 시간 블록으로 배치할 수 있습니다. 실제 학습 시간과 과제 완료는 위 학습 화면에서 따로 기록하세요.</p>
        <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
          <div className="space-y-2"><Label htmlFor="learning-plan-date">공부할 날짜</Label><DatePicker id="learning-plan-date" ariaLabel="공부할 날짜" value={plannedOn} onValueChange={setPlannedOn} minValue={today} todayValue={today} disabled={pending} required /></div>
          <div className="w-36 space-y-2"><Label htmlFor="learning-plan-minutes">예상 시간(분)</Label><Input id="learning-plan-minutes" type="number" min={5} max={240} step={1} value={minutes} onChange={(event) => setMinutes(event.target.value)} disabled={pending} required /></div>
          <Button type="submit" disabled={pending}>{pending ? "계획 추가 중…" : "할 일에 학습 계획 추가"}</Button>
        </form>
        {result ? <p role={result.ok ? "status" : "alert"} className="text-sm">{result.message}</p> : null}
        {result?.ok && result.taskId ? <div className="flex flex-wrap gap-4 text-sm"><Link className="text-primary underline" href={`/tasks?taskId=${encodeURIComponent(result.taskId)}`}>할 일 확인</Link><Link className="text-primary underline" href="/calendar">캘린더에서 시간 배치</Link></div> : null}
      </CardContent>
    </Card>
  );
}
