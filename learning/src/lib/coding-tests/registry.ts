import type { ComponentType } from "react";

import ComplexityContent, {
  metadata as complexityMetadata,
  problems as complexityProblems,
} from "../../../content/coding-tests/01-complexity-problem-solving.mdx";
import ArraysStringsContent, {
  metadata as arraysStringsMetadata,
  problems as arraysStringsProblems,
} from "../../../content/coding-tests/02-arrays-strings-simulation.mdx";
import HashPrefixContent, {
  metadata as hashPrefixMetadata,
  problems as hashPrefixProblems,
} from "../../../content/coding-tests/03-hash-prefix-sum.mdx";
import StackQueueContent, {
  metadata as stackQueueMetadata,
  problems as stackQueueProblems,
} from "../../../content/coding-tests/04-stack-queue.mdx";
import SortingSearchContent, {
  metadata as sortingSearchMetadata,
  problems as sortingSearchProblems,
} from "../../../content/coding-tests/05-sorting-binary-search.mdx";
import TwoPointersContent, {
  metadata as twoPointersMetadata,
  problems as twoPointersProblems,
} from "../../../content/coding-tests/06-two-pointers-window.mdx";
import BacktrackingContent, {
  metadata as backtrackingMetadata,
  problems as backtrackingProblems,
} from "../../../content/coding-tests/07-recursion-backtracking.mdx";
import GraphSearchContent, {
  metadata as graphSearchMetadata,
  problems as graphSearchProblems,
} from "../../../content/coding-tests/08-graph-search.mdx";
import HeapGreedyContent, {
  metadata as heapGreedyMetadata,
  problems as heapGreedyProblems,
} from "../../../content/coding-tests/09-heap-greedy.mdx";
import DynamicProgrammingContent, {
  metadata as dynamicProgrammingMetadata,
  problems as dynamicProgrammingProblems,
} from "../../../content/coding-tests/10-dynamic-programming.mdx";

import { lessons } from "@learning/lib/content/registry";
import type { CodingTestProblem, CodingTestUnitMeta } from "./schemas";
import { codingTestUnitMetaSchema } from "./schemas";
import { validateCodingTestEntries } from "./validation";

type RawCodingTestUnit = {
  Content: ComponentType;
  metadata: unknown;
  problems: unknown;
};

const rawUnits: RawCodingTestUnit[] = [
  {
    Content: ComplexityContent,
    metadata: complexityMetadata,
    problems: complexityProblems,
  },
  {
    Content: ArraysStringsContent,
    metadata: arraysStringsMetadata,
    problems: arraysStringsProblems,
  },
  {
    Content: HashPrefixContent,
    metadata: hashPrefixMetadata,
    problems: hashPrefixProblems,
  },
  {
    Content: StackQueueContent,
    metadata: stackQueueMetadata,
    problems: stackQueueProblems,
  },
  {
    Content: SortingSearchContent,
    metadata: sortingSearchMetadata,
    problems: sortingSearchProblems,
  },
  {
    Content: TwoPointersContent,
    metadata: twoPointersMetadata,
    problems: twoPointersProblems,
  },
  {
    Content: BacktrackingContent,
    metadata: backtrackingMetadata,
    problems: backtrackingProblems,
  },
  {
    Content: GraphSearchContent,
    metadata: graphSearchMetadata,
    problems: graphSearchProblems,
  },
  {
    Content: HeapGreedyContent,
    metadata: heapGreedyMetadata,
    problems: heapGreedyProblems,
  },
  {
    Content: DynamicProgrammingContent,
    metadata: dynamicProgrammingMetadata,
    problems: dynamicProgrammingProblems,
  },
];

const validated = validateCodingTestEntries(
  rawUnits,
  new Set(lessons.map((lesson) => lesson.metadata.id)),
);
const contentById = new Map(
  rawUnits.map((unit) => [
    codingTestUnitMetaSchema.parse(unit.metadata).id,
    unit.Content,
  ]),
);

export type CodingTestUnitRecord = {
  metadata: CodingTestUnitMeta;
  problems: CodingTestProblem[];
  Content: ComponentType;
};

export type CodingTestProblemRecord = CodingTestProblem & {
  unitId: string;
  unitSlug: string;
  unitTitle: string;
};

export const codingTestUnits: readonly CodingTestUnitRecord[] = validated.map(
  (unit) => ({
    ...unit,
    Content: contentById.get(unit.metadata.id)!,
  }),
);

export const codingTestProblems: readonly CodingTestProblemRecord[] =
  codingTestUnits.flatMap((unit) =>
    unit.problems.map((problem) => ({
      ...problem,
      unitId: unit.metadata.id,
      unitSlug: unit.metadata.slug,
      unitTitle: unit.metadata.title,
    })),
  );

const unitById = new Map(
  codingTestUnits.map((unit) => [unit.metadata.id, unit]),
);
const unitBySlug = new Map(
  codingTestUnits.map((unit) => [unit.metadata.slug, unit]),
);
const problemById = new Map(
  codingTestProblems.map((problem) => [problem.id, problem]),
);

export function getCodingTestUnitById(id: string) {
  return unitById.get(id);
}

export function getCodingTestUnitBySlug(slug: string) {
  return unitBySlug.get(slug);
}

export function getCodingTestProblemById(id: string) {
  return problemById.get(id);
}

export function getCodingTestProblem(unitSlug: string, problemSlug: string) {
  return unitBySlug
    .get(unitSlug)
    ?.problems.find((problem) => problem.slug === problemSlug);
}

export function getAdjacentCodingTestUnits(unitId: string) {
  const index = codingTestUnits.findIndex(
    (unit) => unit.metadata.id === unitId,
  );
  return {
    previous: index > 0 ? codingTestUnits[index - 1] : undefined,
    next:
      index >= 0 && index < codingTestUnits.length - 1
        ? codingTestUnits[index + 1]
        : undefined,
  };
}

export function getCodingTestUnitsForLesson(lessonId: string) {
  return codingTestUnits.filter((unit) =>
    unit.metadata.relatedLessonIds.includes(lessonId),
  );
}

export const codingTestStats = {
  units: codingTestUnits.length,
  problems: codingTestProblems.length,
  estimatedMinutes: codingTestUnits.reduce(
    (total, unit) => total + unit.metadata.estimatedMinutes,
    0,
  ),
};
