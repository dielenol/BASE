import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/modules/auth/session", () => ({
  requireUser: vi.fn(),
  AuthenticationError: class AuthenticationError extends Error {},
}));
vi.mock("@learning/lib/db/queries", () => ({ ensureUser: vi.fn() }));

import {
  isLocalAuthBypassEnabled,
  OwnerAccessError,
  ownerErrorResponse,
} from "@learning/lib/auth/owner";

describe("owner access boundary", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("never enables local bypass in production", () => {
    vi.stubEnv("AUTH_DEV_BYPASS", "true");
    vi.stubEnv("DATABASE_URL", "postgresql://localhost/life_os_test");
    vi.stubEnv("NODE_ENV", "production");
    expect(isLocalAuthBypassEnabled()).toBe(false);
  });

  it("maps unauthenticated and non-owner access to distinct statuses", async () => {
    const unauthenticated = ownerErrorResponse(new OwnerAccessError("AUTH_REQUIRED"));
    const nonOwner = ownerErrorResponse(new OwnerAccessError("OWNER_ONLY"));
    const misconfigured = ownerErrorResponse(new OwnerAccessError("AUTH_NOT_CONFIGURED"));
    expect(unauthenticated?.status).toBe(401);
    expect(nonOwner?.status).toBe(403);
    expect(misconfigured?.status).toBe(503);
    await expect(nonOwner?.json()).resolves.toEqual({
      error: "소유자 권한이 필요합니다.",
    });
  });
});
