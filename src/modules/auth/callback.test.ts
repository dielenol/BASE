import { afterEach, describe, expect, it, vi } from "vitest";

import {
  reportAuthJsError,
  runAuthCallbackSideEffect,
} from "@/modules/auth/callback";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("authentication callback recovery", () => {
  it("continues authentication after optional calendar recovery fails", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL_REGION", "sin1");
    const failure = Object.assign(new Error("database connection failed"), { code: "08006" });
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(runAuthCallbackSideEffect(
      "restore_calendar_authorization",
      async () => { throw failure; },
    )).resolves.toBe(false);

    expect(readEvent(error)).toMatchObject({
      level: "error",
      message: "auth_callback_side_effect_failed",
      step: "restore_calendar_authorization",
      errorName: "Error",
      errorCode: "08006",
      region: "sin1",
    });
    expect(error.mock.calls[0]?.[0]).not.toContain(failure.message);
  });

  it("reports a successful side effect without writing an error", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(runAuthCallbackSideEffect(
      "restore_calendar_authorization",
      async () => undefined,
    )).resolves.toBe(true);

    expect(error).not.toHaveBeenCalled();
  });

  it("keeps the Auth.js cause in one structured log entry", () => {
    vi.stubEnv("NODE_ENV", "production");
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const cause = new Error("database connection failed");
    Object.assign(cause, { code: "08006" });
    const authError = Object.assign(new Error("callback failed"), {
      type: "CallbackRouteError",
      cause: { err: cause, provider: "google" },
    });

    reportAuthJsError(authError);

    expect(readEvent(error)).toMatchObject({
      level: "error",
      message: "auth_error",
      errorType: "CallbackRouteError",
      provider: "google",
      errorName: "Error",
      errorCode: "08006",
    });
    expect(error.mock.calls[0]?.[0]).not.toContain(cause.message);
  });

  it("does not copy Drizzle query parameters into logs", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const failure = new Error("Failed query: insert\nparams: encrypted-access-token");

    await runAuthCallbackSideEffect(
      "restore_calendar_authorization",
      async () => { throw failure; },
    );

    expect(error.mock.calls[0]?.[0]).not.toContain("encrypted-access-token");
  });
});

function readEvent(error: ReturnType<typeof vi.spyOn>) {
  expect(error).toHaveBeenCalledOnce();
  return JSON.parse(String(error.mock.calls[0]?.[0])) as Record<string, unknown>;
}
