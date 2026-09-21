import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { curriculumDefinitions } from "@learning/lib/curricula/definitions";
import { competencyDefinitionById } from "@learning/lib/curricula/competencies";

const requirements = (id: string) =>
  curriculumDefinitions
    .find((route) => route.id === id)!
    .stages.flatMap((stage) => stage.requirements);

describe("Life OS curriculum reinforcement", () => {
  it("keeps common AI development required and AI product evidence JD-conditional", () => {
    const fe = requirements("frontend-career");
    expect(
      fe.find((entry) => entry.competencyId === "competency-ai-assisted-sdlc")
        ?.importance,
    ).toBe("required");
    expect(
      fe.find(
        (entry) => entry.competencyId === "competency-measurable-ai-feature",
      )?.importance,
    ).toBe("conditional");
    expect(
      fe.find(
        (entry) => entry.competencyId === "competency-structured-output-evals",
      )?.importance,
    ).toBe("optional");
    expect(
      fe.find(
        (entry) => entry.competencyId === "competency-company-interview-pack",
      )?.importance,
    ).toBe("required");
    expect(
      fe.find((entry) => entry.competencyId === "competency-mock-interview")
        ?.prerequisiteRequirementIds,
    ).toContain("requirement-fe-company-interview-pack");
  });

  it("requires durable execution, release lifecycle, product and data protection while keeping distributed depth optional", () => {
    const fs = requirements("fullstack-ax");
    for (const id of [
      "agent-runtime",
      "ai-release-lifecycle",
      "product-collaboration",
      "security-data-lifecycle",
    ]) {
      const competencyId = `competency-${id}`;
      expect(
        fs.find((entry) => entry.competencyId === competencyId)?.importance,
        id,
      ).toBe("required");
      expect(competencyDefinitionById.get(competencyId)?.sourceRefs).toEqual([
        { kind: "guided-activity", id: `guided-activity-${id}` },
      ]);
    }
    expect(
      fs.find(
        (entry) =>
          entry.competencyId === "competency-distributed-failure-semantics",
      )?.importance,
    ).toBe("optional");
    const capstone = fs.find(
      (entry) => entry.competencyId === "competency-end-to-end-capstone",
    )!;
    expect(capstone.prerequisiteRequirementIds).toEqual(
      expect.arrayContaining([
        "requirement-fs-product-collaboration",
        "requirement-fs-ai-release-lifecycle",
        "requirement-fs-security-data-lifecycle",
      ]),
    );
  });

  it("retains IDs while bumping materially changed evidence criteria", () => {
    for (const id of [
      "experience-vault",
      "resume-portfolio",
      "mock-interview",
      "timed-coding-mock",
      "frontend-practical",
      "measurable-ai-feature",
      "end-to-end-capstone",
    ]) {
      expect(
        competencyDefinitionById.get(`competency-${id}`)?.criteriaVersion,
        id,
      ).toBe(2);
    }
    expect(curriculumDefinitions.map((route) => route.version)).toEqual([4, 3]);
  });

  it("preserves official pg_restore links outside internal route rewriting", async () => {
    for (const id of ["data-reliability", "cache-queue-data-operations"]) {
      const source = await readFile(
        `content/workshops/guided-activity-${id}.mdx`,
        "utf8",
      );
      expect(source).toContain(
        "https://www.postgresql.org/docs/16/app-pgrestore.html",
      );
      expect(source).not.toContain("learning-pgrestore.html");
    }
  });

  it("connects capstone to the product and security exercises rather than merely listing topics", async () => {
    const capstone = await readFile(
      "content/workshops/guided-activity-end-to-end-capstone.mdx",
      "utf8",
    );
    for (const id of [
      "product-collaboration",
      "security-data-lifecycle",
      "ai-release-lifecycle",
      "agent-runtime",
    ]) {
      expect(capstone).toContain(`/learning/workshops/guided-activity-${id}`);
    }
    const product = await readFile(
      "content/workshops/guided-activity-product-collaboration.mdx",
      "utf8",
    );
    expect(product).toContain("개인 리허설");
    expect(product).toContain("## 직접 작성할 양식");
    expect(product).toContain("표본6건은 통계적 인과");
  });
});
