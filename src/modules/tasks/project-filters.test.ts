import { describe, expect, it } from "vitest";
import { filterProjects } from "@/modules/tasks/project-filters";
import type { ProjectSummary } from "@/modules/tasks/types";

const project: ProjectSummary = { id: "project", name: "학습 프로젝트", description: "프론트엔드", status: "active", color: "#64748b", icon: "folder", dueOn: null, areaId: "area", areaName: "학습", lastReviewedAt: "2026-09-01T00:00:00Z", reviewIntervalDays: 7, createdAt: "2026-09-01T00:00:00Z", completedTaskCount: 0, openTaskCount: 2, totalTaskCount: 2, nextActionCount: 0 };

describe("project filters", () => {
  it("combines text and area and distinguishes waiting work from an actionable next step", () => {
    expect(filterProjects([project], { query: "프론트", areaId: "area", attention: "no-next-action" })).toEqual([project]);
    expect(filterProjects([{ ...project, nextActionCount: 1 }], { attention: "no-next-action" })).toEqual([]);
    expect(filterProjects([{ ...project, status: "completed" }], { attention: "no-next-action" })).toEqual([]);
    expect(filterProjects([project], { areaId: "none" })).toEqual([]);
  });
  it("uses the same review due policy as project badges", () => {
    expect(filterProjects([project], { attention: "review" }, new Date("2026-09-22T00:00:00Z"))).toHaveLength(1);
    expect(filterProjects([project], { attention: "review" }, new Date("2026-09-02T00:00:00Z"))).toHaveLength(0);
  });
});
