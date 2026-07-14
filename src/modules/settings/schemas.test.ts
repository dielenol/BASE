import { describe, expect, it } from "vitest";

import { isValidTimeZone, timeZoneSchema } from "@/modules/settings/schemas";

describe("settings schemas", () => {
  it("accepts IANA zones and rejects arbitrary labels", () => {
    expect(isValidTimeZone("Asia/Seoul")).toBe(true);
    expect(isValidTimeZone("America/New_York")).toBe(true);
    expect(timeZoneSchema.safeParse({ timeZone: "not/a-zone" }).success).toBe(false);
  });
});
