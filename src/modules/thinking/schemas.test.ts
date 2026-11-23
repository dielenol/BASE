import { describe, expect, it } from "vitest";

import { applyThinkingProposalSchema, thinkingContextSelectionSchema, thinkingProposalPayloadSchema } from "@/modules/thinking/schemas";

const thought = { key: "choice", title: "방향", kind: "decision", content: "결정 문구", summary: "" };
const firstId = "1a8bd602-3845-4ef5-8f2c-0af4e5af33d0";
const secondId = "2a8bd602-3845-4ef5-8f2c-0af4e5af33d0";

describe("thinking request validation", () => {
  it("rejects AI-confirmed decisions, duplicate edges, and duplicate selection keys", () => {
    expect(thinkingProposalPayloadSchema.safeParse({ thoughts: [{ ...thought, decisionStatus: "confirmed" }], relations: [] }).success).toBe(false);
    expect(thinkingProposalPayloadSchema.safeParse({
      thoughts: [thought],
      relations: [
        { key: "one", from: firstId, to: secondId, kind: "supports" },
        { key: "two", from: firstId.toUpperCase(), to: secondId, kind: "supports" },
      ],
    }).success).toBe(false);
    expect(applyThinkingProposalSchema.safeParse({ requestId: firstId, thoughtKeys: ["choice", "choice"], relationKeys: [] }).success).toBe(false);
  });

  it("requires a single exact scope for each document", () => {
    const source = { thoughtId: firstId, revision: "d".repeat(32) };
    expect(thinkingContextSelectionSchema.safeParse([{ ...source, mode: "excerpt", excerpt: "   " }]).success).toBe(false);
    expect(thinkingContextSelectionSchema.safeParse([{ ...source, mode: "full", excerpt: "불필요" }]).success).toBe(false);
    expect(thinkingContextSelectionSchema.safeParse([{ ...source, mode: "full" }, { ...source, mode: "summary" }]).success).toBe(false);
  });
});
