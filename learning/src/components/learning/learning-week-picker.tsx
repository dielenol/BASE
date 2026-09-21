"use client";

import Link from "next/link";

import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Label } from "@/components/ui/label";
import { shiftLearningDate } from "@learning/lib/domain/calendar";

export function LearningWeekPicker({ week, currentWeek, today }: { week: string; currentWeek: string; today: string }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 rounded-xl border bg-card p-4">
      <form action="/learning/review" className="flex flex-wrap items-end gap-3">
        <div className="space-y-2"><Label htmlFor="learning-review-week">회고할 주의 날짜</Label><DatePicker id="learning-review-week" name="week" defaultValue={week} todayValue={today} ariaLabel="회고할 주의 날짜" required /></div>
        <Button type="submit" variant="outline">선택한 주 보기</Button>
      </form>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" asChild><Link href={`/learning/review?week=${shiftLearningDate(week, -7)}`}>이전 주</Link></Button>
        {week < currentWeek ? <><Button variant="outline" asChild><Link href={`/learning/review?week=${shiftLearningDate(week, 7)}`}>다음 주</Link></Button><Button variant="ghost" asChild><Link href="/learning/review">이번 주</Link></Button></> : <Button variant="outline" disabled>다음 주</Button>}
      </div>
    </div>
  );
}
