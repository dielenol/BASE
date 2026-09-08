import Link from "next/link";
import { GraduationCap } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getLearningOverview } from "@/modules/learning/overview";

export async function LearningOverviewCard({ userId, timeZone, weekStart }: { userId: string; timeZone: string; weekStart?: string }) {
  let summary;
  try {
    summary = await getLearningOverview(userId, timeZone, new Date(), weekStart);
  } catch (error) {
    console.error("learning_overview_failed", { name: error instanceof Error ? error.name : "UnknownError" });
  }
  return (
    <Card aria-label="학습 요약">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><GraduationCap className="size-4" />학습</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {summary ? (
          <>
            <p className="text-sm">
              <strong>{summary.minutes}분</strong> / 주간 목표 {summary.goalMinutes}분
              {weekStart ? <span className="ml-2 text-xs text-muted-foreground">{weekStart} 시작 주</span> : null}
            </p>
            <p className="text-sm text-muted-foreground">
              {summary.started
                ? `지금 복습할 수업 ${summary.dueLessons}개 · 용어 ${summary.dueGlossary}개 · 코딩 ${summary.dueCoding}개 · 보완할 과제 ${summary.revisions}개`
                : "Week 0부터 준비하고 수업·실습·학습 기록을 시작하세요."}
            </p>
          </>
        ) : <p role="status" className="text-sm text-muted-foreground">학습 요약을 불러오지 못했습니다. 학습 화면에서 다시 확인하세요.</p>}
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm"><Link href={summary && !summary.started ? "/learning/start" : "/learning"}>학습 열기</Link></Button>
          <Button asChild size="sm" variant="outline"><Link href="/learning/review">학습 회고 기록</Link></Button>
        </div>
      </CardContent>
    </Card>
  );
}
