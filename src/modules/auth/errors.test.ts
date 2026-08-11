import { describe, expect, it, vi } from "vitest";

vi.mock("@/modules/auth/session", () => ({
  AuthenticationError: class AuthenticationError extends Error {},
}));

import { jsonError } from "@/lib/http";
import {
  GoogleReauthorizationRequiredError,
  isGoogleReauthorizationFailureMessage,
} from "@/modules/auth/errors";

describe("Google authorization errors", () => {
  it("returns an actionable conflict instead of an internal server error", async () => {
    const response = jsonError(new GoogleReauthorizationRequiredError("invalid_grant"));

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({
      error: "GOOGLE_REAUTH_REQUIRED",
      message: "Google Calendar 권한이 만료되었습니다. Google 권한을 다시 연결해주세요.",
    });
  });

  it("recognizes the legacy invalid_grant diagnostic", () => {
    expect(isGoogleReauthorizationFailureMessage(
      "Google token refresh failed: invalid_grant",
    )).toBe(true);
    expect(isGoogleReauthorizationFailureMessage("backendError")).toBe(false);
  });
});
