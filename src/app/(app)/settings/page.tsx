import { Archive, Bell, CalendarDays, DatabaseBackup, Palette, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";

import { BackupSettings } from "@/components/backup-settings";
import { CalendarSettings } from "@/components/calendar-settings";
import { PageHeader } from "@/components/page-header";
import { PushSettings } from "@/components/push-settings";
import { ThemeSettings } from "@/components/theme-settings";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePageUser } from "@/modules/auth/page";
import { listCalendars } from "@/modules/calendar/repository";

export const metadata: Metadata = { title: "설정" };

export default async function SettingsPage() {
  const user = await requirePageUser();
  const calendars = await listCalendars(user.id);
  return (
    <>
      <PageHeader eyebrow="Control center" title="설정" description={`${user.email} · ${user.timeZone} · 단일 사용자`} />
      <div className="space-y-4">
        <SettingsCard icon={CalendarDays} title="Google Calendar" description="캘린더 선택, 증분 동기화와 webhook을 관리합니다."><CalendarSettings calendars={calendars} /></SettingsCard>
        <div className="grid gap-4 lg:grid-cols-2">
          <SettingsCard icon={Bell} title="알림" description="작업 마감과 시간 블록은 Life OS Web Push로 보냅니다."><PushSettings /></SettingsCard>
          <SettingsCard icon={Palette} title="화면" description="PWA와 웹에서 같은 테마를 사용합니다."><ThemeSettings /></SettingsCard>
          <SettingsCard icon={DatabaseBackup} title="백업" description="JSON 내보내기와 AES-256-GCM 정기 백업을 제공합니다."><BackupSettings /></SettingsCard>
          <SettingsCard icon={ShieldCheck} title="보안" description="운영 로그에는 제목, 설명, 금액이나 메모를 기록하지 않습니다."><p className="text-xs leading-5 text-muted-foreground">OAuth 토큰은 서버에서 암호화해 저장하고, API마다 사용자 소유권을 다시 확인합니다. 다른 Google 계정은 allowlist에서 거부됩니다.</p></SettingsCard>
        </div>
        <Alert><Archive /><AlertTitle>TimeTree는 기록 보관용입니다</AlertTitle><AlertDescription>새 가족 일정은 Google Calendar 또는 Life OS에서만 작성합니다. 과거 TimeTree 일정은 가져오거나 스크래핑하지 않습니다.</AlertDescription></Alert>
      </div>
    </>
  );
}

function SettingsCard({ icon: Icon, title, description, children }: { icon: typeof CalendarDays; title: string; description: string; children: React.ReactNode }) {
  return <Card><CardHeader><div className="flex items-start gap-3"><div className="grid size-9 place-items-center rounded-xl bg-muted"><Icon className="size-4" /></div><div><CardTitle>{title}</CardTitle><CardDescription className="mt-1">{description}</CardDescription></div></div></CardHeader><CardContent>{children}</CardContent></Card>;
}
