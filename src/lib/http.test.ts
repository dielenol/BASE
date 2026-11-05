import { DrizzleQueryError } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/modules/auth/session", () => ({ AuthenticationError: class AuthenticationError extends Error {} }));

import { jsonError } from "./http";

afterEach(() => vi.restoreAllMocks());

describe("unexpected request failures", () => {
  it("keeps private originals and query parameters out of the DB failure log", async () => {
    const logger = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const privateText = "비공개 원문과 AI 근거";
    const cause = Object.assign(new Error(`database rejected ${privateText}`), { code: "23505", detail: privateText });
    const error = new DrizzleQueryError("insert into documents (body) values ($1)", [privateText], cause);
    const response = jsonError(error);
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "INTERNAL_ERROR" });
    expect(logger).toHaveBeenCalledWith("Life OS request failed", { name: "DrizzleQueryError", code: "23505" });
    expect(JSON.stringify(logger.mock.calls)).not.toContain(privateText);
    expect(JSON.stringify(logger.mock.calls)).not.toContain("insert into");
  });

  it("does not log unexpected error messages or arbitrary error codes", () => {
    const logger = vi.spyOn(console, "error").mockImplementation(() => undefined);
    jsonError(Object.assign(new Error("private response"), { code: "private failure" }));
    expect(logger).toHaveBeenCalledWith("Life OS request failed", { name: "Error", code: undefined });
  });
});
