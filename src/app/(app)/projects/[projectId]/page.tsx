import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ProjectDetail } from "@/components/project-detail";
import { requirePageUser } from "@/modules/auth/page";
import { getProjectDetail, listAreas } from "@/modules/tasks/repository";

export const metadata: Metadata = { title: "프로젝트 상세" };

export default async function ProjectDetailPage({ params, searchParams }: PageProps<"/projects/[projectId]">) {
  const user = await requirePageUser();
  const { projectId } = await params;
  const query = await searchParams;
  const sort = query.sort === "due" || query.sort === "planned" || query.sort === "title" || query.sort === "created" ? query.sort : "priority";
  const result = await Promise.all([
    getProjectDetail(user.id, projectId, { page: Math.max(1, Number(query.page) || 1), sort }),
    listAreas(user.id),
  ]).catch(() => null);
  if (!result) notFound();
  const [project, areas] = result;
  return <ProjectDetail project={project} areas={areas} timeZone={user.timeZone} sort={sort} />;
}
