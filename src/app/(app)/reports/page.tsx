import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { ReportView } from "@/components/reports/report-view";
import { Button } from "@/components/ui/button";
import { requirePageUser } from "@/modules/auth/page";
import { getProgressReport } from "@/modules/reports/repository";
export const metadata: Metadata = { title: "통합 리포트" };
export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const mode = params.period === "monthly" ? "monthly" : "weekly";
  const user = await requirePageUser();
  const report = await getProgressReport(user.id, user.timeZone, mode);
  return <><PageHeader eyebrow="Growth" title="통합 리포트" description="작업, 프로젝트, 학습, 습관과 가계 흐름을 같은 기간으로 확인합니다." actions={<div className="flex flex-wrap gap-2"><Button asChild variant={mode === "weekly" ? "default" : "outline"}><Link href="/reports?period=weekly" aria-current={mode === "weekly" ? "page" : undefined}>주간</Link></Button><Button asChild variant={mode === "monthly" ? "default" : "outline"}><Link href="/reports?period=monthly" aria-current={mode === "monthly" ? "page" : undefined}>월간</Link></Button></div>} /><ReportView report={report} /></>;
}
