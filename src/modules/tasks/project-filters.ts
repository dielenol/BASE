import { isProjectReviewDue } from "@/modules/tasks/domain";
import type { ProjectSummary } from "@/modules/tasks/types";

export function filterProjects<T extends ProjectSummary>(projects: T[], filters: { query?: string; areaId?: string; attention?: string }, now = new Date()) {
  const query = filters.query?.trim().toLocaleLowerCase("ko-KR") ?? "";
  return projects.filter((project) => {
    if (query && !`${project.name} ${project.description ?? ""}`.toLocaleLowerCase("ko-KR").includes(query)) return false;
    if (filters.areaId && (filters.areaId === "none" ? project.areaId !== null : project.areaId !== filters.areaId)) return false;
    if (filters.attention === "review" && !isProjectReviewDue(project, now)) return false;
    if (filters.attention === "no-next-action" && (project.status !== "active" || (project.nextActionCount ?? project.openTaskCount) !== 0)) return false;
    return true;
  });
}
