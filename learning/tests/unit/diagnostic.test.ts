import { describe, expect, it } from "vitest";

import {
  diagnosticQuestions,
  recommendModule,
  scoreDiagnostic,
} from "@learning/lib/diagnostic/questions";

describe("diagnostic scoring", () => {
  it("scores all-correct answers and recommends the final module", () => {
    const answers = Object.fromEntries(
      diagnosticQuestions.map((question) => [question.id, question.answer]),
    );
    const scores = scoreDiagnostic(answers);
    expect(Object.values(scores).every((score) => score === 100)).toBe(true);
    expect(recommendModule(scores)).toBe("week-16");
  });

  it("recommends the earliest weak foundation", () => {
    expect(
      recommendModule({
        web: 50,
        javascript: 100,
        "typescript-react": 100,
        backend: 100,
        database: 100,
        ai: 100,
      }),
    ).toBe("week-01");
  });
});
