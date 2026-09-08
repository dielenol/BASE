import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { authMock, ensureUserMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  ensureUserMock: vi.fn(),
}));

vi.mock("@/modules/auth/session", () => ({
  requireUser: authMock,
  AuthenticationError: class AuthenticationError extends Error {},
}));
vi.mock("@/lib/env", () => ({ isDevelopmentBypassEnabled: () => false }));
vi.mock("@learning/lib/content/registry", () => ({
  getLessonBySlug: vi.fn(),
  getLessonById: vi.fn(),
}));
vi.mock("@learning/lib/db/queries", () => ({
  createAssignment: vi.fn(),
  ensureUser: ensureUserMock,
  finishAiRun: vi.fn(),
  getUserSettings: vi.fn(),
  recordAiRun: vi.fn(),
  reserveAiRun: vi.fn(),
  getAssignment: vi.fn(),
  getLatestSubmission: vi.fn(),
  saveFeedback: vi.fn(),
}));

import { AuthenticationError } from "@/modules/auth/session";

import { POST as assignments } from "@learning/app/api/ai/assignments/route";
import { POST as feedback } from "@learning/app/api/ai/feedback/route";
import { POST as hints } from "@learning/app/api/ai/hints/route";

describe.each([
  { route: "assignments", POST: assignments },
  { route: "feedback", POST: feedback },
  { route: "hints", POST: hints },
])("AI $route owner boundary", ({ route, POST }) => {
  beforeEach(() => {
    authMock.mockReset();
    ensureUserMock.mockReset();
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  it("rejects a direct unauthenticated request with 401", async () => {
    authMock.mockRejectedValue(new AuthenticationError());
    const response = await POST(
      new Request(`http://localhost/api/ai/${route}`, { method: "POST" }),
    );
    expect(response.status).toBe(401);
    expect(ensureUserMock).not.toHaveBeenCalled();
  });

  it("scopes profiles to the authenticated Life UUID, ignoring legacy bypass variables", async () => {
    const lifeId = "b926bca0-1944-4f0a-8a9c-4fbe6b6d9a82";
    vi.stubEnv("AUTH_BYPASS", "true");
    vi.stubEnv("AUTH_BYPASS_USER_ID", "another-user");
    authMock.mockResolvedValue({ id: lifeId });
    const response = await POST(
      new Request(`http://localhost/api/learning/ai/${route}`, { method: "POST" }),
    );
    expect(response.status).toBe(400);
    expect(ensureUserMock).toHaveBeenCalledExactlyOnceWith(lifeId);
  });

  it("reauthenticates every request after an owner request", async () => {
    authMock.mockResolvedValueOnce({ id: "b926bca0-1944-4f0a-8a9c-4fbe6b6d9a82" });
    authMock.mockRejectedValueOnce(new AuthenticationError());
    // The owner reaches JSON validation. The following request must fail before it.
    const first = await POST(new Request(`http://localhost/api/ai/${route}`, { method: "POST" }));
    const second = await POST(new Request(`http://localhost/api/ai/${route}`, { method: "POST" }));
    expect(first.status).toBe(400);
    expect(second.status).toBe(401);
    expect(authMock).toHaveBeenCalledTimes(2);
    expect(ensureUserMock).toHaveBeenCalledExactlyOnceWith("b926bca0-1944-4f0a-8a9c-4fbe6b6d9a82");
  });
});
