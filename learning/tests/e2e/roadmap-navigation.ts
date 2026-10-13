import { expect, type Page } from "@playwright/test";
import { getCurriculumDefinition } from "../../src/lib/curricula/definitions";

export async function openRoadmapRequirement(page: Page, curriculumId: string, requirementId: string) {
  const curriculum = getCurriculumDefinition(curriculumId);
  const stage = curriculum.stages.find((item) => item.requirements.some((requirement) => requirement.id === requirementId));
  if (!stage) throw new Error(`Missing roadmap requirement: ${curriculumId}/${requirementId}`);
  await page.goto(`/learning/roadmap?route=${curriculum.id}`);
  await page.getByRole("link", { name: `${stage.title} 상세 활동 보기`, exact: true }).click();
  await expect(page.getByRole("main").locator(`[data-roadmap-stage="${stage.id}"]`)).toBeVisible();
  await expect(page.getByRole("main").locator(`#${requirementId}`)).toBeVisible();
}
