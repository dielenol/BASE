import { describe, expect, it } from "vitest";
import { assertJobOutcome, careerJobOutcomes, careerJobStages, immutableSnapshot } from "@/modules/career/domain";

describe("career submission invariants", () => {
  it("permits results only on closed applications and requires an explicit closed result", () => {
    for (const stage of careerJobStages) {
      if (stage === "closed") {
        expect(() => assertJobOutcome(stage, null)).toThrow();
        for (const outcome of careerJobOutcomes) expect(() => assertJobOutcome(stage, outcome)).not.toThrow();
      } else {
        expect(() => assertJobOutcome(stage, null)).not.toThrow();
        for (const outcome of careerJobOutcomes) expect(() => assertJobOutcome(stage, outcome)).toThrow();
      }
    }
  });
  it("detaches named resume and portfolio snapshots from later draft mutations", () => {
    const draft = { title: "지원본", content: { summary: "당시 내용", cases: [{ title: "원래 사례" }] } };
    const saved = immutableSnapshot(draft);
    draft.content.summary = "새 내용";
    draft.content.cases[0].title = "새 사례";
    expect(saved.content).toEqual({ summary: "당시 내용", cases: [{ title: "원래 사례" }] });
  });
});
