import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { PlanningBoard } from "@/components/planning/planning-board";
import { requirePageUser } from "@/modules/auth/page";
import { getCalendarHealth } from "@/modules/calendar/repository";
export const metadata: Metadata = { title: "주간 배치" };
export default async function PlanningPage() {
  const user = await requirePageUser();
  const health = await getCalendarHealth(user.id);
  return <><PageHeader eyebrow="Planning" title="주간 배치" description="이번 주나 다음 주의 빈 시간을 확인하고, 작업별 제안을 선택해 배치합니다." /><PlanningBoard health={health} /></>;
}
