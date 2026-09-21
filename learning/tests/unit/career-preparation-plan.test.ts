import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { CAREER_PREPARATION_TARGET, careerPlanPhases, careerWeeklySchedule, getCareerPlanPosition } from "@learning/lib/career/preparation-plan";
import { competencyDefinitionById } from "@learning/lib/curricula/competencies";
import { createEvidenceSnapshot, evaluateCompletionRule } from "@learning/lib/curricula/progress";

describe("career preparation deadline plan", () => {
  it("budgets every day inside 14 hours and covers the whole target window without gaps", () => {
    expect(new Set(careerWeeklySchedule.map((day) => day.day)).size).toBe(7);
    expect(careerWeeklySchedule.every((day) => day.minutes === 120)).toBe(true);
    expect(careerWeeklySchedule.reduce((sum, day) => sum + day.minutes, 0)).toBe(CAREER_PREPARATION_TARGET.weeklyMinutes);
    expect(careerPlanPhases[0]!.startOn).toBe(CAREER_PREPARATION_TARGET.startOn);
    expect(careerPlanPhases.at(-1)!.endOn).toBe(CAREER_PREPARATION_TARGET.finalTargetOn);
    for (let index = 1; index < careerPlanPhases.length; index++) {
      expect(Date.parse(careerPlanPhases[index]!.startOn) - Date.parse(careerPlanPhases[index - 1]!.endOn)).toBe(86_400_000);
    }
  });

  it("changes phases at Korean midnight without treating elapsed phases as completed", () => {
    expect(getCareerPlanPosition(new Date("2026-09-20T14:59:59Z")).status).toBe("upcoming");
    expect(getCareerPlanPosition(new Date("2026-09-20T15:00:00Z")).phase?.id).toBe("baseline");
    expect(getCareerPlanPosition(new Date("2026-10-31T14:59:59Z")).phase?.id).toBe("baseline");
    expect(getCareerPlanPosition(new Date("2026-10-31T15:00:00Z")).phase?.id).toBe("frontend");
    expect(getCareerPlanPosition(new Date("2028-03-31T14:59:59Z")).status).toBe("active");
    expect(getCareerPlanPosition(new Date("2028-03-31T15:00:00Z")).status).toBe("ended");
  });

  it("connects every plan workshop link to a registered guide with a matching ID", () => {
    const registry = readFileSync("src/lib/workshops/registry.ts", "utf8");
    const hrefs = [...careerWeeklySchedule.map((day) => day.href), ...careerPlanPhases.flatMap((phase) => phase.links.map((link) => link.href))];
    for (const href of hrefs) {
      if (!href.startsWith("/learning/workshops/")) continue;
      const slug = href.split("/").at(-1)!;
      expect(existsSync(path.join("content/workshops", `${slug}.mdx`)), href).toBe(true);
      expect(registry, href).toContain(`content/workshops/${slug}.mdx`);
    }
  });

  it("expires monthly review evidence while leaving its stored snapshot intact", () => {
    const competency = competencyDefinitionById.get("competency-monthly-career-review")!;
    const snapshot = createEvidenceSnapshot({ competencyEvidence: [{
      competencyId: competency.id, criteriaVersion: 1, demonstratedDepth: 2,
      status: "self_verified", completedAt: "2026-09-21T00:00:00Z", contentFingerprint: "monthly-september",
    }] });
    const evaluate = (date: string) => evaluateCompletionRule(competency.defaultCompletionRule, competency, 2, snapshot, { now: new Date(date) });
    expect(evaluate("2026-11-04T00:00:00Z").satisfied).toBe(true);
    expect(evaluate("2026-11-06T00:00:00Z").satisfied).toBe(false);
    expect(evaluate("2026-11-04T00:00:00Z").satisfied).toBe(true);
  });
});
