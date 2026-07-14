import { describe, expect, it } from "vitest";

import { dateKeySchema } from "@/lib/validation";

describe("date-key validation", () => {
  it("accepts real dates and rejects overflow dates", () => {
    expect(dateKeySchema.safeParse("2026-02-28").success).toBe(true);
    expect(dateKeySchema.safeParse("2026-02-30").success).toBe(false);
    expect(dateKeySchema.safeParse("2026-13-01").success).toBe(false);
  });
});
