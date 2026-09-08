import { Bot, Database, ShieldCheck } from "lucide-react";

import { SettingsForm } from "@learning/components/forms/settings-form";
import { PageHeading } from "@learning/components/shared/page-heading";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  isLocalAuthBypassEnabled,
  requireOwnerPage,
} from "@learning/lib/auth/owner";
import { curricula, getCurriculum } from "@learning/lib/curricula/registry";
import { getUserSettings } from "@learning/lib/db/queries";

export const metadata = { title: "설정" };

export default async function SettingsPage() {
  const userId = await requireOwnerPage();
  const user = await getUserSettings(userId);
  const localAuthBypass = isLocalAuthBypassEnabled();
  const primaryCurriculum = getCurriculum(user?.primaryCurriculumId);
  const curriculumOptions = curricula.map((curriculum) => ({
    id: curriculum.id,
    label: curriculum.shortTitle,
    summary: curriculum.summary,
    pace: curriculum.paceLabel,
  }));
  return (
    <div className="space-y-8">
      <PageHeading
        eyebrow="Workspace settings"
        title="학습 목표와 안전 한도"
        description="환경의 비밀값은 서버에서만 관리합니다. 여기서는 제품 수준의 개인 설정만 변경합니다."
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_.8fr]">
        <Card className="bg-card/60">
          <CardHeader>
            <CardTitle className="text-lg">개인 설정</CardTitle>
          </CardHeader>
          <CardContent>
            <SettingsForm
              displayName={user?.displayName ?? "Developer"}
              weeklyGoalMinutes={user?.weeklyGoalMinutes ?? 900}
              dailyAiLimit={user?.dailyAiLimit ?? 20}
              primaryCurriculumId={primaryCurriculum.id}
              curriculumOptions={curriculumOptions}
            />
          </CardContent>
        </Card>
        <div className="space-y-4">
          <SystemCard
            icon={ShieldCheck}
            title="Life OS 로그인"
            status={localAuthBypass ? "로컬 개발" : "Google 세션"}
            copy={
              localAuthBypass
                ? "로컬 개발용 AUTH_DEV_BYPASS를 사용 중입니다. 운영 환경에서는 Life OS의 Google 로그인이 필요합니다."
                : "Life OS의 Auth.js Google 로그인을 함께 사용합니다. 학습 공간의 별도 계정 설정은 필요하지 않습니다."
            }
          />
          <SystemCard
            icon={Database}
            title="PostgreSQL persistence"
            status="server only"
            copy="진도, 과제, 제출, 학습 시간과 회고는 관계형 제약과 함께 저장됩니다."
          />
          <SystemCard
            icon={Bot}
            title="AI trust boundary"
            status={process.env.AI_MODEL ?? "fallback mode"}
            copy="AI는 과제와 피드백을 제안하지만 verified 상태를 변경할 권한은 없습니다."
          />
        </div>
      </div>
      <Card className="border-primary/20 bg-primary/6 shadow-none">
        <CardContent className="flex gap-3 p-5 text-sm leading-6 text-muted-foreground">
          <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" />
          <p>
            <span className="text-foreground">운영 안전 원칙 · </span>
            production에서는 AUTH_DEV_BYPASS가 무시됩니다. 서버는 데이터 접근
            직전에 현재 Life OS 사용자를 확인하고, 그 사용자의 학습 기록만
            조회하거나 변경합니다.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

function SystemCard({
  icon: Icon,
  title,
  status,
  copy,
}: {
  icon: typeof ShieldCheck;
  title: string;
  status: string;
  copy: string;
}) {
  return (
    <Card className="bg-card/45 shadow-none">
      <CardContent className="p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-medium">
            <Icon className="size-4 text-primary" />
            {title}
          </div>
          <Badge variant="outline" className="font-mono text-[10px]">
            {status}
          </Badge>
        </div>
        <p className="mt-3 text-xs leading-5 text-muted-foreground">{copy}</p>
      </CardContent>
    </Card>
  );
}
