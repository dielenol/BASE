import {
  AlertTriangle,
  Archive,
  CircleCheckBig,
  CirclePause,
  CirclePlay,
  FolderKanban,
  type LucideIcon,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { AreaManagerDialog } from "@/components/area-manager-dialog";
import { CreateProjectDialog } from "@/components/create-project-dialog";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { ProjectIcon } from "@/components/project-icon";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { filterProjects } from "@/modules/tasks/project-filters";
import { Progress } from "@/components/ui/progress";
import { pageGuides } from "@/content/page-guides";
import { cn } from "@/lib/utils";
import { requirePageUser } from "@/modules/auth/page";
import { getProjectTaskPresentation, isProjectReviewDue } from "@/modules/tasks/domain";
import { listAreas, listProjects } from "@/modules/tasks/repository";
import type { ProjectSummary } from "@/modules/tasks/types";

export const metadata: Metadata = { title: "프로젝트" };

type ProjectStatusGroup = {
  status: ProjectSummary["status"];
  title: string;
  badgeLabel: string;
  description: string;
  icon: LucideIcon;
  accentClassName: string;
  iconClassName: string;
  badgeClassName: string;
  cardClassName: string;
};

const PROJECT_STATUS_GROUPS = [
  {
    status: "active",
    title: "진행 중",
    badgeLabel: "진행",
    description: "지금 실행 중인 프로젝트",
    icon: CirclePlay,
    accentClassName: "border-l-blue-500",
    iconClassName: "bg-blue-500/10 text-blue-700 dark:text-blue-300",
    badgeClassName: "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300",
    cardClassName: "bg-card",
  },
  {
    status: "on_hold",
    title: "보류",
    badgeLabel: "보류",
    description: "잠시 멈춰 둔 프로젝트",
    icon: CirclePause,
    accentClassName: "border-l-amber-500",
    iconClassName: "bg-amber-500/10 text-amber-700 dark:text-amber-300",
    badgeClassName: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
    cardClassName: "bg-amber-500/[0.025]",
  },
  {
    status: "completed",
    title: "완료",
    badgeLabel: "완료",
    description: "완료 기준을 달성한 프로젝트",
    icon: CircleCheckBig,
    accentClassName: "border-l-emerald-500",
    iconClassName: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    badgeClassName: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    cardClassName: "bg-emerald-500/[0.025]",
  },
  {
    status: "archived",
    title: "보관",
    badgeLabel: "보관",
    description: "현재 실행 목록에서 물러난 프로젝트",
    icon: Archive,
    accentClassName: "border-l-muted-foreground/40",
    iconClassName: "bg-muted text-muted-foreground",
    badgeClassName: "border-border bg-muted text-muted-foreground",
    cardClassName: "bg-muted/30 shadow-none",
  },
] as const satisfies readonly ProjectStatusGroup[];

export default async function ProjectsPage({ searchParams }: PageProps<"/projects">) {
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q : "";
  const areaId = typeof params.areaId === "string" ? params.areaId : "";
  const attention = typeof params.attention === "string" ? params.attention : "";
  const user = await requirePageUser();
  const [projectRows, areaRows] = await Promise.all([listProjects(user.id), listAreas(user.id)]);
  const now = new Date();
  const visibleProjects = filterProjects(projectRows, { query, areaId, attention }, now);
  const projectGroups = PROJECT_STATUS_GROUPS
    .map((group) => ({
      ...group,
      projects: visibleProjects
        .filter((project) => project.status === group.status)
        .map((project) => ({
          ...project,
          taskPresentation: getProjectTaskPresentation(project),
          reviewDue: isProjectReviewDue(project, now),
        })),
    }))
    .filter((group) => group.projects.length > 0);

  return (
    <>
      <PageHeader eyebrow="Outcomes" title="프로젝트" description="완료 가능한 결과물과 다음 행동을 영역별로 관리합니다." guide={pageGuides.projects} actions={<><AreaManagerDialog areas={areaRows} /><CreateProjectDialog areas={areaRows} /></>} />
      <form key={JSON.stringify([query, areaId, attention])} className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="space-y-2"><Label htmlFor="project-search">프로젝트 검색</Label><Input id="project-search" name="q" defaultValue={query} placeholder="이름과 완료 기준 검색" /></div>
        <div className="space-y-2"><Label htmlFor="project-area-filter">영역</Label><SearchableSelect id="project-area-filter" name="areaId" defaultValue={areaId} options={[{ value: "", label: "전체 영역" }, { value: "none", label: "영역 없음" }, ...areaRows.map((area) => ({ value: area.id, label: area.name }))]} /></div>
        <div className="space-y-2"><Label htmlFor="project-attention-filter">점검 대상</Label><SearchableSelect id="project-attention-filter" name="attention" defaultValue={attention} options={[{ value: "", label: "전체" }, { value: "review", label: "검토 필요" }, { value: "no-next-action", label: "다음 행동 없음" }]} /></div>
        <div className="flex items-end gap-2"><Button type="submit" variant="outline">필터 적용</Button><Button variant="ghost" asChild><Link href="/projects">초기화</Link></Button></div>
      </form>
      <p className="mb-4 text-sm text-muted-foreground">전체 {projectRows.length}개 중 {visibleProjects.length}개</p>
      {projectRows.length > 0 && visibleProjects.length === 0 && <EmptyState icon={FolderKanban} title="조건에 맞는 프로젝트가 없습니다" description="검색어나 영역, 점검 대상 조건을 바꿔 보세요." />}
      {projectRows.length === 0 ? <EmptyState icon={FolderKanban} title="프로젝트가 없습니다" description="완료 기준이 있는 결과물을 하나 만들어 보세요." /> : (
        <div className="space-y-9" data-project-status-groups>
          {projectGroups.map((group) => {
            const GroupIcon = group.icon;
            const headingId = `project-status-${group.status}`;
            return (
              <section
                key={group.status}
                aria-labelledby={headingId}
                data-project-status-group={group.status}
                className="space-y-3"
              >
                <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 border-l-2 pl-3", group.accentClassName)}>
                  <div className="flex items-center gap-2">
                    <span className={cn("grid size-7 place-items-center rounded-lg", group.iconClassName)}>
                      <GroupIcon aria-hidden="true" className="size-4" />
                    </span>
                    <h2 id={headingId} className="font-heading text-lg font-semibold">{group.title}</h2>
                    <span className="text-xs tabular-nums text-muted-foreground">{group.projects.length}개</span>
                  </div>
                  <p className="text-xs text-muted-foreground">{group.description}</p>
                </div>
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {group.projects.map((project) => (
                    <Link
                      key={project.id}
                      href={`/projects/${project.id}`}
                      className="rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Card
                        data-project-status={project.status}
                        className={cn("h-full overflow-hidden transition hover:-translate-y-0.5 hover:shadow-md", group.cardClassName)}
                      >
                        <div className="h-1" style={{ backgroundColor: project.color }} />
                        <CardHeader>
                          <div className="flex min-w-0 items-start justify-between gap-3">
                            <div className="flex min-w-0 items-center gap-3">
                              <ProjectIcon icon={project.icon} color={project.color} size="lg" />
                              <div className="min-w-0">
                                <CardTitle className="truncate text-base">{project.name}</CardTitle>
                                <CardDescription className="mt-1 truncate">{project.areaName ?? "영역 없음"}</CardDescription>
                              </div>
                            </div>
                            <div className="flex shrink-0 flex-col items-end gap-1.5">
                              {project.reviewDue && (
                                <Badge
                                  variant="outline"
                                  data-project-review-due
                                  className="border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                                >
                                  <AlertTriangle aria-hidden="true" />
                                  검토 필요
                                </Badge>
                              )}
                              <Badge
                                variant="outline"
                                data-project-status-badge={project.status}
                                className={group.badgeClassName}
                              >
                                {group.badgeLabel}
                              </Badge>
                            </div>
                          </div>
                        </CardHeader>
                        <CardContent className="space-y-4">
                          <p className="min-h-10 text-xs leading-5 text-muted-foreground">{project.description || "완료 기준이 아직 없습니다."}</p>
                          <div>
                            <div className="mb-2 flex justify-between text-[11px] text-muted-foreground">
                              <span>완료 작업</span>
                              <span>{project.taskPresentation.completedTaskCount}/{project.totalTaskCount} · 열린 작업 {project.taskPresentation.openTaskCount}</span>
                            </div>
                            <Progress value={project.taskPresentation.progress * 100} />
                          </div>
                          {project.dueOn && <p className="text-xs">마감 {project.dueOn}</p>}
                        </CardContent>
                      </Card>
                    </Link>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
