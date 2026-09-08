import { describe, expect, it, vi } from "vitest";

vi.mock("@/modules/auth/session", () => ({
  requireUser: vi.fn(),
  AuthenticationError: class AuthenticationError extends Error {},
}));
vi.mock("@learning/lib/db/queries", () => ({ ensureUser: vi.fn() }));

import { actionFailure } from "@learning/lib/actions/state";
import { userFacingError } from "@learning/lib/errors/user-facing-error";

describe("server action error safety", () => {
  it("returns intentional safe errors", () => {
    expect(actionFailure(userFacingError("다시 입력해 주세요."))).toEqual({
      status: "error",
      message: "다시 입력해 주세요.",
    });
  });

  it("does not expose unexpected error messages", () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = actionFailure(new Error("password=secret database host=internal.example"));
    expect(result.message).not.toContain("secret");
    expect(result.message).toContain("오류 ID");
    expect(consoleSpy).toHaveBeenCalledWith(
      "server_action_failed",
      expect.objectContaining({ errorName: "Error" }),
    );
    consoleSpy.mockRestore();
  });
});
