import type { Metadata } from "next";
import Link from "next/link";
import { CalendarRecovery } from "@/components/calendar-recovery";
import { OfflineRecoveryPanel } from "@/components/offline-recovery-panel";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { requirePageUser } from "@/modules/auth/page";
import { listCalendarRecovery } from "@/modules/calendar/mutations";
export const metadata: Metadata = { title: "복구함" };
export default async function RecoveryPage() {
  const user = await requirePageUser();
  const recovery = await listCalendarRecovery(user.id);
  return <>
    <PageHeader title="복구함" description="저장 대기 작업과 일정 변경을 확인하고 이어서 처리합니다." actions={<Button variant="outline" asChild><Link href="/settings">설정</Link></Button>} />
    <div className="space-y-6"><OfflineRecoveryPanel /><CalendarRecovery initialRecovery={recovery} timeZone={user.timeZone} /></div>
  </>;
}
