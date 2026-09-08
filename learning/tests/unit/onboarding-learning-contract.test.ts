import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { onboardingChecks, onboardingLessons } from "@learning/lib/onboarding/guide";
import { validateOnboardingGuide } from "@learning/lib/onboarding/validation";

const applicationRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);
const packageJson = JSON.parse(
  readFileSync(path.join(applicationRoot, "package.json"), "utf8"),
) as { scripts: Record<string, string> };
const composeSource = readFileSync(
  path.join(applicationRoot, "docker-compose.yml"),
  "utf8",
);

function guide() {
  return {
    lessons: structuredClone(onboardingLessons),
    checks: structuredClone(onboardingChecks),
    packageScripts: Object.keys(packageJson.scripts),
    composeSource,
  };
}

function withFirstCommand(command: string) {
  const input = guide();
  return {
    ...input,
    lessons: input.lessons.map((lesson, lessonIndex) => ({
      ...lesson,
      steps: lesson.steps.map((step, stepIndex) => ({
        ...step,
        command: lessonIndex === 0 && stepIndex === 0 ? command : step.command,
      })),
    })),
  };
}

describe("Week 0 learning contract", () => {
  it("uses the same tool versions as the CI workflow and its runnable example", () => {
    const versionStep = onboardingLessons
      .find((lesson) => lesson.id === "environment")!
      .steps.find((step) => step.id === "versions")!;
    const nodeMajor = versionStep.expected.match(/Node\.js는 v(\d+)\.x/)?.[1];
    const pnpmVersion = versionStep.expected.match(/pnpm은 ([\d.]+)/)?.[1];
    expect(nodeMajor).toBeDefined();
    expect(pnpmVersion).toBeDefined();
    for (const filename of [
      ".github/workflows/ci.yml",
      "learning/learning-labs/week-12/ci.example.yml",
    ]) {
      const workflow = readFileSync(path.join(applicationRoot, filename), "utf8");
      expect(workflow.match(/node-version: (\d+)/)?.[1], filename).toBe(nodeMajor);
      expect(workflow.match(/version: ([\d.]+)\n/)?.[1], filename).toBe(pnpmVersion);
    }
    expect(versionStep.recovery).toContain(`npm install --global pnpm@${pnpmVersion}`);
  });

  it("connects each readiness check to taught procedures and real project commands", () => {
    expect(() => validateOnboardingGuide(guide())).not.toThrow();
  });

  it.each(["pnpm validate", "pnpm run validate"])(
    "rejects the original nonexistent script regression: %s",
    (command) => {
      expect(() => validateOnboardingGuide(withFirstCommand(command))).toThrow(
        "package.json에 없는 pnpm 명령 validate",
      );
    },
  );

  it.each(["docker compose up -d db", "docker compose exec -T db psql"])(
    "rejects the original nonexistent Compose service: %s",
    (command) => {
      expect(() => validateOnboardingGuide(withFirstCommand(command))).toThrow(
        "docker-compose.yml에 없는 서비스 db",
      );
    },
  );

  it("rejects readiness demands that do not link to any taught lesson", () => {
    const input = guide();
    expect(() =>
      validateOnboardingGuide({
        ...input,
        checks: input.checks.map((check, index) => ({
          ...check,
          lessonIds:
            index === 0 ? ["untaught-authentication"] : check.lessonIds,
        })),
      }),
    ).toThrow("가르치지 않은 수업 untaught-authentication");
  });

  it.each(["where", "expected", "recovery"] as const)(
    "rejects a procedure with no %s, even when it has an executable command",
    (field) => {
      const input = guide();
      expect(() =>
        validateOnboardingGuide({
          ...input,
          lessons: input.lessons.map((lesson, lessonIndex) => ({
            ...lesson,
            steps: lesson.steps.map((step, stepIndex) => ({
              ...step,
              ...(lessonIndex === 0 && stepIndex === 0 ? { [field]: "" } : {}),
            })),
          })),
        }),
      ).toThrow(`.${field}: 내용이 비어 있습니다.`);
    },
  );

  it("rejects official links that do not tell learners what to read", () => {
    const input = guide();
    expect(() =>
      validateOnboardingGuide({
        ...input,
        lessons: input.lessons.map((lesson, index) => ({
          ...lesson,
          resources: lesson.resources.map((resource) => ({
            ...resource,
            reading: index === 0 ? "" : resource.reading,
          })),
        })),
      }),
    ).toThrow(".resource.reading: 내용이 비어 있습니다.");
  });

  it("rejects a readiness check with no observable result", () => {
    const input = guide();
    expect(() =>
      validateOnboardingGuide({
        ...input,
        checks: input.checks.map((check, index) => ({
          ...check,
          evidence: index === 0 ? "" : check.evidence,
        })),
      }),
    ).toThrow(".evidence: 내용이 비어 있습니다.");
  });
});
