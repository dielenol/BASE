type LessonForValidation = {
  id: string;
  title: string;
  goal: string;
  concepts: readonly { term: string; meaning: string }[];
  steps: readonly {
    id: string;
    title: string;
    where: string;
    instruction: string;
    command?: string;
    language?: "shell" | "text";
    expected: string;
    recovery: string;
  }[];
  evidence: string;
  resources: readonly { title: string; url: string; reading: string }[];
};

type CheckForValidation = {
  name: string;
  label: string;
  lessonIds: readonly string[];
  evidence: string;
};

const requiredCheckNames = ["runtime", "git", "database", "requirements"];
const pnpmBuiltins = new Set(["--version", "install", "exec"]);

function requireText(value: string, location: string) {
  if (!value.trim())
    throw new Error(`Week 0 ${location}: 내용이 비어 있습니다.`);
}

/** Read service names from this repository's two-space-indented Compose file. */
function composeServiceNames(source: string) {
  const serviceSection = source.match(
    /^services:\s*\n([\s\S]*?)(?=^\S|$(?![\s\S]))/m,
  )?.[1];
  const names = Array.from(
    (serviceSection ?? "").matchAll(/^ {2}([\w-]+):\s*$/gm),
    (match) => match[1],
  );
  if (!names.length) {
    throw new Error(
      "Week 0: docker-compose.yml의 서비스 이름을 찾지 못했습니다.",
    );
  }
  return new Set(names);
}

/**
 * Check executable references, not whether prose is pedagogically sufficient.
 * The supported examples use pnpm [run] SCRIPT and docker compose ACTION SERVICE.
 */
export function validateOnboardingGuide(input: {
  lessons: readonly LessonForValidation[];
  checks: readonly CheckForValidation[];
  packageScripts: readonly string[];
  composeSource: string;
}) {
  const scripts = new Set(input.packageScripts);
  const services = composeServiceNames(input.composeSource);
  const lessonIds = new Set<string>();
  const coveredLessonIds = new Set<string>();

  for (const lesson of input.lessons) {
    if (!lesson.id || lessonIds.has(lesson.id)) {
      throw new Error(`Week 0 중복되거나 빈 수업 id: ${lesson.id}`);
    }
    lessonIds.add(lesson.id);
    for (const key of ["title", "goal", "evidence"] as const) {
      requireText(lesson[key], `${lesson.id}.${key}`);
    }
    if (!lesson.concepts.length || !lesson.steps.length) {
      throw new Error(
        `Week 0 ${lesson.id}: 개념 설명과 실습 절차가 필요합니다.`,
      );
    }
    for (const concept of lesson.concepts) {
      requireText(concept.term, `${lesson.id}.concept.term`);
      requireText(concept.meaning, `${lesson.id}.concept.meaning`);
    }

    const stepIds = new Set<string>();
    for (const step of lesson.steps) {
      if (!step.id || stepIds.has(step.id)) {
        throw new Error(
          `Week 0 ${lesson.id}: 중복되거나 빈 단계 id ${step.id}`,
        );
      }
      stepIds.add(step.id);
      const location = `${lesson.id}/${step.id}`;
      for (const key of [
        "title",
        "where",
        "instruction",
        "expected",
        "recovery",
      ] as const) {
        requireText(step[key], `${location}.${key}`);
      }

      if (!step.command || step.language === "text") continue;
      const pnpmCommands = step.command.matchAll(
        /\bpnpm[ \t]+(?:run[ \t]+)?([\w:@.-]+)/g,
      );
      for (const [, command] of pnpmCommands) {
        if (!pnpmBuiltins.has(command) && !scripts.has(command)) {
          throw new Error(
            `Week 0 ${location}: package.json에 없는 pnpm 명령 ${command}`,
          );
        }
      }

      const composeCommands = step.command.matchAll(
        /\bdocker[ \t]+compose[ \t]+(up|ps|exec|logs|stop|start|restart)\b([^\n;&|]*)/g,
      );
      for (const [, action, argumentText] of composeCommands) {
        const args = argumentText.trim().split(/\s+/).filter(Boolean);
        let index = 0;
        while (args[index]?.startsWith("-")) {
          const option = args[index++];
          if (["--tail", "--since", "--timeout", "-t"].includes(option))
            index++;
        }
        // An omitted service means all services. exec requires a target.
        const service = args[index];
        if (
          (!service && action === "exec") ||
          (service && !services.has(service))
        ) {
          throw new Error(
            `Week 0 ${location}: docker-compose.yml에 없는 서비스 ${service ?? "(누락)"}`,
          );
        }
      }
    }

    for (const resource of lesson.resources) {
      for (const key of ["title", "url", "reading"] as const) {
        requireText(resource[key], `${lesson.id}.resource.${key}`);
      }
    }
  }

  const checkNames = new Set<string>();
  for (const check of input.checks) {
    if (
      checkNames.has(check.name) ||
      !requiredCheckNames.includes(check.name)
    ) {
      throw new Error(`Week 0 알 수 없거나 중복된 완료 체크: ${check.name}`);
    }
    checkNames.add(check.name);
    requireText(check.label, `${check.name}.label`);
    requireText(check.evidence, `${check.name}.evidence`);
    if (!check.lessonIds.length) {
      throw new Error(
        `Week 0 ${check.name}: 완료 체크에 연결된 실습이 없습니다.`,
      );
    }
    for (const id of check.lessonIds) {
      if (!lessonIds.has(id)) {
        throw new Error(
          `Week 0 ${check.name}: 가르치지 않은 수업 ${id}를 요구합니다.`,
        );
      }
      coveredLessonIds.add(id);
    }
  }
  for (const name of requiredCheckNames) {
    if (!checkNames.has(name))
      throw new Error(`Week 0 완료 체크 누락: ${name}`);
  }
  for (const id of lessonIds) {
    if (!coveredLessonIds.has(id)) {
      throw new Error(
        `Week 0 ${id}: 실습 결과를 확인하는 완료 체크가 없습니다.`,
      );
    }
  }
}
