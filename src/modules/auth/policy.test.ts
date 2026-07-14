import { describe, expect, it } from "vitest";

import { isAllowedGoogleEmail } from "@/modules/auth/policy";

describe("Google account allowlist", () => {
  it("allows only the configured email, case-insensitively", () => {
    expect(isAllowedGoogleEmail("Owner@Example.com", "owner@example.com")).toBe(true);
    expect(isAllowedGoogleEmail("owner+other@example.com", "owner@example.com")).toBe(false);
    expect(isAllowedGoogleEmail("attacker@example.com", "owner@example.com")).toBe(false);
  });

  it("fails closed when either email is missing", () => {
    expect(isAllowedGoogleEmail(undefined, "owner@example.com")).toBe(false);
    expect(isAllowedGoogleEmail("owner@example.com", undefined)).toBe(false);
  });
});
