import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import { createCustomEmoji } from "@/modules/knowledge/custom-emojis";

describe("custom emoji uploads", () => {
  it("rejects empty images before creating an asset", async () => {
    await expect(
      createCustomEmoji(
        randomUUID(),
        "empty",
        new File([], "empty.png", { type: "image/png" }),
      ),
    ).rejects.toMatchObject({
      code: "CUSTOM_EMOJI_EMPTY_FILE",
      status: 400,
    });
  });
});
