import { FolderKanban } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { AreaManagerDialog } from "@/components/area-manager-dialog";
import { CreateProjectDialog } from "@/components/create-project-dialog";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { ProjectIcon } from "@/components/project-icon";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { pageGuides } from "@/content/page-guides";
import { requirePageUser } from "@/modules/auth/page";
import { listAreas, listProjects } from "@/modules/tasks/repository";

export const metadata: Metadata = { title: "프로젝트" };

export default async function ProjectsPage() {
  const user = await requirePageUser();
  const [projectRows, areaRows] = await Promise.all([listProjects(user.id), listAreas(user.id)]);
  return (
    <>
      <PageHeader eyebrow="Outcomes" title="프로젝트" description="완료 가능한 결과물과 다음 행동을 영역별로 관리합니다." guide={pageGuides.projects} actions={<><AreaManagerDialog areas={areaRows} /><CreateProjectDialog areas={areaRows} /></>} />
      {projectRows.length === 0 ? <EmptyState icon={FolderKanban} title="활성 프로젝트가 없습니다" description="완료 기준이 있는 결과물을 하나 만들어 보세요." /> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {projectRows.map((project) => (
            <Link key={project.id} href={`/projects/${project.id}`} className="rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Card className="h-full overflow-hidden transition hover:-translate-y-0.5 hover:shadow-md">
              <div className="h-1" style={{ backgroundColor: project.color }} />
              <CardHeader><div className="flex items-start justify-between gap-3"><div className="flex min-w-0 items-center gap-3"><ProjectIcon icon={project.icon} color={project.color} size="lg" /><div className="min-w-0"><CardTitle className="truncate text-base">{project.name}</CardTitle><CardDescription className="mt-1 truncate">{project.areaName ?? "영역 없음"}</CardDescription></div></div><Badge variant="outline">{{ active: "진행", on_hold: "보류", completed: "완료", archived: "보관" }[project.status]}</Badge></div></CardHeader>
              <CardContent className="space-y-4"><p className="min-h-10 text-xs leading-5 text-muted-foreground">{project.description || "완료 기준이 아직 없습니다."}</p><div><div className="mb-2 flex justify-between text-[11px] text-muted-foreground"><span>완료 작업</span><span>{project.completedTaskCount}/{project.totalTaskCount} · 열린 작업 {project.openTaskCount}</span></div><Progress value={project.totalTaskCount > 0 ? (project.completedTaskCount / project.totalTaskCount) * 100 : 0} /></div>{project.dueOn && <p className="text-xs">마감 {project.dueOn}</p>}</CardContent>
            </Card>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
