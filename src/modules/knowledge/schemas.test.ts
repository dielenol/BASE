import { describe, expect, it } from "vitest";

import {
  customEmojiNameSchema,
  updateDocumentSchema,
} from "@/modules/knowledge/schemas";

describe("knowledge document schemas", () => {
  it("accepts only cover positions between 0 and 100", () => {
    expect(updateDocumentSchema.safeParse({ coverPosition: 0 }).success).toBe(true);
    expect(updateDocumentSchema.safeParse({ coverPosition: 100 }).success).toBe(true);
    expect(updateDocumentSchema.safeParse({ coverPosition: -1 }).success).toBe(false);
    expect(updateDocumentSchema.safeParse({ coverPosition: 101 }).success).toBe(false);
  });

  it("accepts only UUID page icon assets", () => {
    expect(updateDocumentSchema.safeParse({
      iconAssetId: "11111111-1111-4111-8111-111111111111",
    }).success).toBe(true);
    expect(updateDocumentSchema.safeParse({ iconAssetId: null }).success).toBe(true);
    expect(updateDocumentSchema.safeParse({ iconAssetId: "not-an-asset" }).success).toBe(false);
  });

  it("normalizes safe custom emoji names and rejects shortcode punctuation", () => {
    expect(customEmojiNameSchema.parse(" Party_Parrot ")).toBe("party_parrot");
    expect(customEmojiNameSchema.parse("신남-2")).toBe("신남-2");
    expect(customEmojiNameSchema.safeParse("a").success).toBe(false);
    expect(customEmojiNameSchema.safeParse(":party:").success).toBe(false);
    expect(customEmojiNameSchema.safeParse("party parrot").success).toBe(false);
  });
});
