import type { Metadata } from "next";
import { Repeat2 } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { CreateHabit, HabitCard } from "@/components/habits/habit-manager";
import { requirePageUser } from "@/modules/auth/page";
import { listGoals } from "@/modules/goals/repository";
import { listHabits, listHabitSeries } from "@/modules/habits/repository";
export const metadata: Metadata = { title: "습관" };
export default async function HabitsPage() {
  const user = await requirePageUser();
  const [habits, series, goals] = await Promise.all([listHabits(user.id, user.timeZone), listHabitSeries(user.id), listGoals(user.id)]);
  return <><PageHeader eyebrow="Growth" title="습관" description="반복 작업을 연결하고 실제 완료일로 이번 주 실천을 확인합니다. 같은 날 여러 번 완료해도 1일로 셉니다." actions={<CreateHabit key={series.map((row) => row.id).join()} series={series} goals={goals} />} />
    <p className="mb-5 text-sm text-muted-foreground">완료 취소는 실천 일수에도 반영됩니다. 습관을 보관하거나 삭제해도 반복 작업은 계속됩니다.</p>
    {habits.length ? <div className="grid gap-4 lg:grid-cols-2">{habits.map((habit) => <HabitCard key={JSON.stringify(habit)} habit={habit} goals={goals} />)}</div> : <EmptyState icon={Repeat2} title="연결한 습관이 없습니다" description="기존 반복 작업을 연결하고 일주일에 실천할 일수를 정하세요." />}
  </>;
}
