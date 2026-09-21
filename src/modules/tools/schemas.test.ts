import { describe, expect, it } from "vitest";

import { isToolUrl, sideProjectInputSchema } from "@/modules/tools/schemas";
import { dayWindowSchema } from "@/modules/settings/schemas";
import { searchPattern } from "@/modules/search/types";

describe("workspace input boundaries", () => {
  it("accepts local tools and rejects executable or credential-bearing URLs", () => {
    expect(isToolUrl("http://127.0.0.1:8000")).toBe(true);
    expect(isToolUrl("https://example.com/project")).toBe(true);
    for (const url of ["javascript:alert(1)", "file:///etc/passwd", "data:text/html,test", "https://secret:pass@example.com"]) expect(isToolUrl(url)).toBe(false);
    expect(sideProjectInputSchema.safeParse({ name: " ", url: "", kind: "link", isLocalOnly: false }).success).toBe(false);
  });
  it("requires a real ordered activity window", () => {
    expect(dayWindowSchema.safeParse({ dayStartTime: "09:30", dayEndTime: "18:00" }).success).toBe(true);
    for (const dayEndTime of ["08:00", "09:30", "24:00", "99:99"]) expect(dayWindowSchema.safeParse({ dayStartTime: "09:30", dayEndTime }).success).toBe(false);
  });
  it("treats search wildcards as literal input", () => {
    expect(searchPattern(" 100%_\\ ")).toBe("%100\\%\\_\\\\%");
  });
});
