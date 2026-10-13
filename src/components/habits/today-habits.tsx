import Link from "next/link";
import { HabitCompletion } from "@/components/habits/habit-completion";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { listHabits } from "@/modules/habits/repository";
export async function TodayHabits({ userId, timeZone, now = new Date() }: { userId: string; timeZone: string; now?: Date }) {
  const habits = (await listHabits(userId, timeZone, now)).filter((habit) => !habit.archived);
  return <Card aria-label="오늘의 습관"><CardHeader><CardTitle className="text-base">오늘의 습관</CardTitle></CardHeader><CardContent className="space-y-4">
    {habits.length ? habits.map((habit) => <div key={habit.id} data-habit-id={habit.id} className="flex flex-wrap items-center justify-between gap-2"><div className="min-w-0"><Link href="/habits" className="break-words text-sm font-medium">{habit.title}</Link><p className="text-xs text-muted-foreground">이번 주 {habit.completedDates.length}일 / 목표 {habit.targetDays}일</p></div><HabitCompletion habit={habit} /></div>) : <p className="text-sm text-muted-foreground">반복 작업을 습관으로 연결해 이번 주 실천을 확인하세요.</p>}
    <Button size="sm" variant="outline" asChild><Link href="/habits">습관 관리</Link></Button>
  </CardContent></Card>;
}
