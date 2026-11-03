import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { compile, run } from "@mdx-js/mdx";
import * as runtime from "react/jsx-runtime";
import remarkGfm from "remark-gfm";

import { interviewQuestions } from "../src/lib/career/question-index";
import { careerStoryPrompts } from "../src/lib/career/story-prompts";
import {
  validateCareerStoryPrompts,
  validateCareerUnits,
  validateInterviewQuestions,
} from "../src/lib/career/validation";
import { validateCodingTestEntries } from "../src/lib/coding-tests/validation";
import { curriculumModules } from "../src/lib/content/catalog";
import {
  lessonCheckRegistry,
  validateLessonChecks,
} from "../src/lib/content/check-questions";
import { glossaryEntries } from "../src/lib/content/glossary";
import { validateCurriculumEntries } from "../src/lib/content/validation";
import {
  competencyDefinitions,
  guidedActivities,
} from "../src/lib/curricula/competencies";
import { curriculumDefinitions } from "../src/lib/curricula/definitions";
import { validateCurriculumCatalog } from "../src/lib/curricula/validation";
import { hardwareGlossaryEntries } from "../src/lib/hardware/glossary";
import {
  validateHardwareGlossaryCoverage,
  validateHardwareUnits,
} from "../src/lib/hardware/validation";
import {
  onboardingChecks,
  onboardingLessons,
} from "../src/lib/onboarding/guide";
import { validateOnboardingGuide } from "../src/lib/onboarding/validation";
import { languageCourses } from "../src/lib/languages/registry";
import { validateLanguageCourses } from "../src/lib/languages/validation";

async function loadMdxModules(contentDirectory: string) {
  const filenames = (await readdir(contentDirectory))
    .filter((filename) => filename.endsWith(".mdx"))
    .toSorted();

  return Promise.all(
    filenames.map(async (filename) => {
      const filePath = path.join(contentDirectory, filename);
      const source = await readFile(filePath, "utf8");
      const compiled = await compile(source, {
        outputFormat: "function-body",
        remarkPlugins: [remarkGfm],
      });
      const contentModule = await run(String(compiled), {
        ...runtime,
        baseUrl: pathToFileURL(filePath),
      });

      return contentModule;
    }),
  );
}

const learningRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const applicationRoot = path.resolve(learningRoot, "..");

async function main() {
  validateLanguageCourses(languageCourses);
  const packageJson = JSON.parse(
    await readFile(path.join(applicationRoot, "package.json"), "utf8"),
  ) as { scripts: Record<string, string> };
  validateOnboardingGuide({
    lessons: onboardingLessons,
    checks: onboardingChecks,
    packageScripts: Object.keys(packageJson.scripts),
    composeSource: await readFile(
      path.join(applicationRoot, "docker-compose.yml"),
      "utf8",
    ),
  });

  const curriculumModulesFromFiles = await loadMdxModules(
    path.join(learningRoot, "content", "curriculum"),
  );
  const entries = curriculumModulesFromFiles.map((contentModule) => ({
    metadata: contentModule.metadata,
    assignment: contentModule.assignment,
  }));

  const lessons = validateCurriculumEntries(entries);
  validateLessonChecks(lessons.map((lesson) => lesson.metadata.id));
  const moduleCounts = new Map<string, number>();
  for (const lesson of lessons) {
    moduleCounts.set(
      lesson.metadata.module,
      (moduleCounts.get(lesson.metadata.module) ?? 0) + 1,
    );
  }

  if (lessons.length !== 32) {
    throw new Error(`lesson은 32개여야 하지만 ${lessons.length}개입니다.`);
  }

  const assignmentCount = lessons.filter((lesson) => lesson.assignment).length;
  if (assignmentCount !== 16) {
    throw new Error(
      `기본 assignment는 16개여야 하지만 ${assignmentCount}개입니다.`,
    );
  }

  for (const curriculumModule of curriculumModules) {
    const count = moduleCounts.get(curriculumModule.id) ?? 0;
    if (count !== 2) {
      throw new Error(
        `${curriculumModule.id}에는 lesson이 2개여야 하지만 ${count}개입니다.`,
      );
    }
  }

  const codingTestModules = await loadMdxModules(
    path.join(learningRoot, "content", "coding-tests"),
  );
  const codingTestUnits = validateCodingTestEntries(
    codingTestModules.map((contentModule) => ({
      metadata: contentModule.metadata,
      problems: contentModule.problems,
    })),
    new Set(lessons.map((lesson) => lesson.metadata.id)),
  );
  const codingTestProblemCount = codingTestUnits.reduce(
    (total, unit) => total + unit.problems.length,
    0,
  );

  if (codingTestUnits.length !== 10) {
    throw new Error(
      `coding test unit은 10개여야 하지만 ${codingTestUnits.length}개입니다.`,
    );
  }
  if (codingTestProblemCount !== 20) {
    throw new Error(
      `coding test problem은 20개여야 하지만 ${codingTestProblemCount}개입니다.`,
    );
  }

  const lessonIds = new Set(lessons.map((lesson) => lesson.metadata.id));
  const careerModules = await loadMdxModules(
    path.join(learningRoot, "content", "career"),
  );
  const careerUnits = validateCareerUnits(
    careerModules.map((contentModule) => ({
      metadata: contentModule.metadata,
    })),
    lessonIds,
  );
  validateCareerStoryPrompts(
    careerStoryPrompts,
    new Set(careerUnits.map((unit) => unit.metadata.id)),
  );
  validateInterviewQuestions(
    interviewQuestions,
    lessonIds,
    new Set(glossaryEntries.map((entry) => entry.id)),
  );
  const hardwareModules = await loadMdxModules(
    path.join(learningRoot, "content", "hardware"),
  );
  const hardwareUnits = validateHardwareUnits(
    hardwareModules.map((contentModule) => ({
      metadata: contentModule.metadata,
    })),
    new Set(hardwareGlossaryEntries.map((entry) => entry.id)),
  );
  validateHardwareGlossaryCoverage(hardwareGlossaryEntries, hardwareUnits);

  if (hardwareUnits.length !== 14) {
    throw new Error(
      `hardware unit은 14개여야 하지만 ${hardwareUnits.length}개입니다.`,
    );
  }

  const validatedCurricula = validateCurriculumCatalog(
    {
      competencies: competencyDefinitions,
      guidedActivities,
      curricula: curriculumDefinitions,
    },
    {
      lessonIds,
      assignmentLessonIds: new Set(
        lessons.flatMap((lesson) =>
          lesson.assignment ? [lesson.metadata.id] : [],
        ),
      ),
      codingUnitIds: new Set(codingTestUnits.map((unit) => unit.metadata.id)),
      careerUnitIds: new Set(careerUnits.map((unit) => unit.metadata.id)),
      careerPromptIds: new Set(careerStoryPrompts.map((prompt) => prompt.id)),
    },
    { requireAllKnownSources: true },
  );

  console.log(
    `Curriculum valid: ${curriculumModules.length} modules, ${lessons.length} lessons, ${Object.values(lessonCheckRegistry).flat().length} checks, ${assignmentCount} assignments, ${codingTestUnits.length} coding-test units, ${codingTestProblemCount} problems, ${careerUnits.length} career units, ${careerStoryPrompts.length} story prompts, ${interviewQuestions.length} interview questions, ${validatedCurricula.curricula.length} goal routes, ${validatedCurricula.competencies.length} competencies, ${hardwareUnits.length} hardware units, ${hardwareGlossaryEntries.length} hardware terms`,
  );
}

void main();
