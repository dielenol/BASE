import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/modules/auth/session", () => ({ requireUser: vi.fn(), AuthenticationError: class AuthenticationError extends Error {} }));
vi.mock("@/modules/learning/planning", async (original) => ({ ...await original<object>(), planLearningTask: vi.fn() }));
vi.mock("@learning/lib/content/registry", () => ({ getLessonBySlug: vi.fn() }));

import { POST } from "@/app/api/learning/plan/route";
import { AuthenticationError, requireUser } from "@/modules/auth/session";
import { planLearningTask } from "@/modules/learning/planning";
import { getLessonBySlug } from "@learning/lib/content/registry";

beforeEach(() => vi.clearAllMocks());
describe("learning planning API boundary", () => {
  const request = (body: unknown, origin = "http://localhost") => new Request("http://localhost/api/learning/plan", { method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body) });
  it("rejects cross-origin and unauthenticated requests before planning", async () => {
    expect((await POST(request({}, "https://unrelated.invalid"))).status).toBe(401);
    expect(requireUser).not.toHaveBeenCalled();
    vi.mocked(requireUser).mockRejectedValueOnce(new AuthenticationError());
    expect((await POST(request({}))).status).toBe(401);
    expect(planLearningTask).not.toHaveBeenCalled();
  });
  it("rejects owner injection and unknown lesson slugs", async () => {
    vi.mocked(requireUser).mockResolvedValue({ id: "trusted", timeZone: "Asia/Seoul" } as Awaited<ReturnType<typeof requireUser>>);
    const body = { lessonSlug: "missing", plannedOn: "2099-01-01", durationMinutes: 40 };
    expect((await POST(request({ ...body, userId: "forged" }))).status).toBe(400);
    vi.mocked(getLessonBySlug).mockReturnValue(undefined);
    expect((await POST(request(body))).status).toBe(404);
    expect(planLearningTask).not.toHaveBeenCalled();
  });
});
