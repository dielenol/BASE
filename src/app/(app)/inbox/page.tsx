import type { Metadata } from "next";

import { InboxCountBadge } from "@/components/inbox-count-badge";
import { InboxTaskPanel } from "@/components/inbox-task-panel";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { pageGuides } from "@/content/page-guides";
import { requirePageUser } from "@/modules/auth/page";
import { listProjectOptions, listTasks } from "@/modules/tasks/repository";

export const metadata: Metadata = { title: "인박스" };

export default async function InboxPage() {
  const user = await requirePageUser();
  const [taskRows, projectRows] = await Promise.all([
    listTasks(user.id, { view: "inbox", limit: 200 }),
    listProjectOptions(user.id),
  ]);
  return (
    <>
      <PageHeader eyebrow="Capture" title="인박스" description="떠오른 것을 판단 없이 모은 뒤, 프로젝트·다음 행동·대기·언젠가로 정리합니다." guide={pageGuides.inbox} actions={<InboxCountBadge serverTaskIds={taskRows.map((task) => task.id)} />} />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        <InboxTaskPanel tasks={taskRows} projects={projectRows} timeZone={user.timeZone} />
        <Card className="h-fit"><CardHeader><CardTitle className="text-sm">정리 질문</CardTitle><CardDescription>각 항목을 한 번만 판단합니다.</CardDescription></CardHeader><CardContent><ol className="space-y-3 text-xs leading-5 text-muted-foreground"><li><b className="text-foreground">1.</b> 행동이 필요한가?</li><li><b className="text-foreground">2.</b> 2분 안에 끝나는가?</li><li><b className="text-foreground">3.</b> 다음 행동과 완료 기준은?</li><li><b className="text-foreground">4.</b> 내가 할 일인가, 기다릴 일인가?</li></ol></CardContent></Card>
      </div>
    </>
  );
}
