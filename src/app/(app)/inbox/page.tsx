import { Inbox } from "lucide-react";
import type { Metadata } from "next";

import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { TaskList } from "@/components/task-list";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { pageGuides } from "@/content/page-guides";
import { requirePageUser } from "@/modules/auth/page";
import { listProjects, listTasks } from "@/modules/tasks/repository";

export const metadata: Metadata = { title: "인박스" };

export default async function InboxPage() {
  const user = await requirePageUser();
  const [taskRows, projectRows] = await Promise.all([
    listTasks(user.id, { view: "inbox", limit: 200 }),
    listProjects(user.id),
  ]);
  return (
    <>
      <PageHeader eyebrow="Capture" title="인박스" description="떠오른 것을 판단 없이 모은 뒤, 프로젝트·다음 행동·대기·언젠가로 정리합니다." guide={pageGuides.inbox} actions={<Badge variant={taskRows.length > 0 ? "default" : "secondary"}>{taskRows.length}개</Badge>} />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        <Card><CardContent className="px-5">{taskRows.length ? <TaskList tasks={taskRows} projects={projectRows} selectable /> : <EmptyState icon={Inbox} title="인박스가 비었습니다" description="좋습니다. 떠오르는 것은 + 버튼으로 바로 붙잡으세요." />}</CardContent></Card>
        <Card className="h-fit"><CardHeader><CardTitle className="text-sm">정리 질문</CardTitle><CardDescription>각 항목을 한 번만 판단합니다.</CardDescription></CardHeader><CardContent><ol className="space-y-3 text-xs leading-5 text-muted-foreground"><li><b className="text-foreground">1.</b> 행동이 필요한가?</li><li><b className="text-foreground">2.</b> 2분 안에 끝나는가?</li><li><b className="text-foreground">3.</b> 다음 행동과 완료 기준은?</li><li><b className="text-foreground">4.</b> 내가 할 일인가, 기다릴 일인가?</li></ol></CardContent></Card>
      </div>
    </>
  );
}
