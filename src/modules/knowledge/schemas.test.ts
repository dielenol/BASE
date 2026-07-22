import { describe, expect, it } from "vitest";

import { updateDocumentSchema } from "@/modules/knowledge/schemas";

describe("knowledge document schemas", () => {
  it("accepts only cover positions between 0 and 100", () => {
    expect(updateDocumentSchema.safeParse({ coverPosition: 0 }).success).toBe(true);
    expect(updateDocumentSchema.safeParse({ coverPosition: 100 }).success).toBe(true);
    expect(updateDocumentSchema.safeParse({ coverPosition: -1 }).success).toBe(false);
    expect(updateDocumentSchema.safeParse({ coverPosition: 101 }).success).toBe(false);
  });
});
