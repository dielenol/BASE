import { generateText, Output } from "ai";
import type { LanguageModel } from "ai";

import {
  assignmentSpecSchema,
  feedbackReportSchema,
} from "@learning/lib/content/schemas";
import { getAiModel } from "./config";
import type { AiPromptParts } from "./prompts";

export async function generateAssignmentSpec(
  prompt: AiPromptParts,
  model: LanguageModel = getAiModel(),
) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const result = await generateText({
        model,
        output: Output.object({ schema: assignmentSpecSchema }),
        ...prompt,
        maxOutputTokens: 1_200,
        temperature: 0,
      });
      return { output: result.output, usage: result.usage };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

export function assertFeedbackCoverage(
  report: { criteria: Array<{ criterion: string }> },
  acceptanceCriteria: readonly string[],
) {
  const actual = report.criteria.map((item) => item.criterion);
  if (
    actual.length !== acceptanceCriteria.length ||
    new Set(actual).size !== actual.length ||
    acceptanceCriteria.some((criterion) => !actual.includes(criterion))
  ) {
    throw new Error("AI feedback criteria do not match acceptance criteria");
  }
}

export async function generateFeedbackReport(
  prompt: AiPromptParts,
  acceptanceCriteria: readonly string[],
  model: LanguageModel = getAiModel(),
) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const result = await generateText({
        model,
        output: Output.object({ schema: feedbackReportSchema }),
        ...prompt,
        maxOutputTokens: 1_400,
        temperature: 0,
      });
      assertFeedbackCoverage(result.output, acceptanceCriteria);
      return { output: result.output, usage: result.usage };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}
