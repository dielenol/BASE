import { describe, expect, it } from "vitest";

import {
  assertAssignmentTransition,
  canTransitionAssignment,
} from "@learning/lib/domain/assignment-status";

describe("assignment state machine", () => {
  it("allows only evidence-driven workflow transitions", () => {
    expect(canTransitionAssignment("in_progress", "submitted")).toBe(true);
    expect(canTransitionAssignment("submitted", "needs_revision")).toBe(true);
    expect(canTransitionAssignment("submitted", "verified")).toBe(true);
    expect(canTransitionAssignment("needs_revision", "submitted")).toBe(true);
  });

  it("does not allow AI-like shortcuts to verified", () => {
    expect(canTransitionAssignment("in_progress", "verified")).toBe(false);
    expect(canTransitionAssignment("needs_revision", "verified")).toBe(false);
    expect(() => assertAssignmentTransition("verified", "submitted")).toThrow(
      "허용되지 않은 과제 상태 전이",
    );
  });
});
