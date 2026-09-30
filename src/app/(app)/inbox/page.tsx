import type { Metadata } from "next";

import { TaskPagination } from "@/components/task-pagination";
import { InboxCountBadge } from "@/components/inbox-count-badge";
import { InboxTaskPanel } from "@/components/inbox-task-panel";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { FilterActions, FilterField, FilterPanel } from "@/components/ui/filter-panel";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { pageGuides } from "@/content/page-guides";
import { requirePageUser } from "@/modules/auth/page";
import { listProjectOptions, listTaskPage } from "@/modules/tasks/repository";

export const metadata: Metadata = { title: "인박스" };

export default async function InboxPage({ searchParams }: PageProps<"/inbox">) {
  const params = await searchParams;
  const user = await requirePageUser();
  const sort = params.sort === "due" || params.sort === "planned" || params.sort === "title" || params.sort === "created" ? params.sort : "priority";
  const [taskPage, projectRows] = await Promise.all([
    listTaskPage(user.id, { view: "inbox", sort, includeAllIds: true, page: Math.max(1, Number(params.page) || 1) }),
    listProjectOptions(user.id),
  ]);
  return (
    <>
      <PageHeader eyebrow="Capture" title="인박스" description="떠오른 것을 판단 없이 모은 뒤, 프로젝트·다음 행동·대기·언젠가로 정리합니다." guide={pageGuides.inbox} actions={<InboxCountBadge serverTaskIds={taskPage.allTaskIds ?? []} />} />
      {/* One sort control reads as a toolbar, not a panel of its own. */}
      <FilterPanel variant="plain" className="mb-1"><FilterField label="인박스 정렬" htmlFor="inbox-task-sort" className="min-w-44 flex-none"><SearchableSelect id="inbox-task-sort" name="sort" defaultValue={sort} options={[{ value: "priority", label: "우선순위" }, { value: "created", label: "등록순" }, { value: "title", label: "제목" }, { value: "due", label: "마감일" }, { value: "planned", label: "계획일" }]} /></FilterField><FilterActions><Button type="submit" variant="outline">적용</Button></FilterActions></FilterPanel>
      <TaskPagination {...taskPage} pathname="/inbox" params={params} />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div id="inbox-capture" className="grid min-w-0 scroll-mt-6">
          <InboxTaskPanel tasks={taskPage.tasks} reconciliationTaskIds={taskPage.allTaskIds} hierarchyContext={taskPage.hierarchyContext} projects={projectRows} timeZone={user.timeZone} />
        </div>
        <Card id="inbox-guide" className="h-fit scroll-mt-6"><CardHeader><CardTitle className="text-sm">정리 질문</CardTitle><CardDescription>각 항목을 한 번만 판단합니다.</CardDescription></CardHeader><CardContent><ol className="space-y-3 text-xs leading-5 text-muted-foreground"><li><b className="text-foreground">1.</b> 행동이 필요한가?</li><li><b className="text-foreground">2.</b> 2분 안에 끝나는가?</li><li><b className="text-foreground">3.</b> 다음 행동과 완료 기준은?</li><li><b className="text-foreground">4.</b> 내가 할 일인가, 기다릴 일인가?</li></ol></CardContent></Card>
      </div>
    </>
  );
}
