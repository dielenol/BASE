import { beforeEach, describe, expect, it, vi } from "vitest";
const { requireUser, workspace, createCase, updateApplication } = vi.hoisted(() => ({ requireUser: vi.fn(), workspace: vi.fn(), createCase: vi.fn(), updateApplication: vi.fn() }));
vi.mock("@/modules/auth/session", () => ({ requireUser, AuthenticationError: class AuthenticationError extends Error {} }));
vi.mock("@/modules/career/repository", () => ({ getCareerWorkspace: workspace, createCareerCase: createCase, updateCareerApplication: updateApplication }));
import { AuthenticationError } from "@/modules/auth/session";
import { GET } from "@/app/api/v1/career/route";
import { POST } from "@/app/api/v1/career/cases/route";
import { PATCH } from "@/app/api/v1/career/applications/[applicationId]/route";
const userId = "11111111-1111-4111-8111-111111111111";
beforeEach(() => { vi.clearAllMocks(); requireUser.mockResolvedValue({ id: userId, timeZone: "Asia/Seoul" }); });

describe("private career routes", () => {
  it("requires authentication to read and sets private no-store caching", async () => {
    requireUser.mockRejectedValueOnce(new AuthenticationError());
    expect((await GET()).status).toBe(401);
    expect(workspace).not.toHaveBeenCalled();
    workspace.mockResolvedValue({ cases: [] });
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(workspace).toHaveBeenCalledWith(userId);
  });
  it("rejects cross-origin mutation before writing or reading the session", async () => {
    const response = await POST(new Request("https://life-os.test/api/v1/career/cases", { method: "POST", headers: { origin: "https://attacker.test", "content-type": "application/json" }, body: "{}" }));
    expect(response.status).toBe(401);
    expect(requireUser).not.toHaveBeenCalled();
    expect(createCase).not.toHaveBeenCalled();
  });
  it("rejects injected submission snapshots and malformed route identities", async () => {
    const request = (body: unknown) => new Request(`https://life-os.test/api/v1/career/applications/${userId}`, { method: "PATCH", headers: { origin: "https://life-os.test", "content-type": "application/json" }, body: JSON.stringify(body) });
    expect((await PATCH(request({ submission: { resume: "injected" } }), { params: Promise.resolve({ applicationId: userId }) })).status).toBe(400);
    expect((await PATCH(request({ notes: "update" }), { params: Promise.resolve({ applicationId: "bad-id" }) })).status).toBe(400);
    expect(updateApplication).not.toHaveBeenCalled();
  });
  it("uses the authenticated owner and preserves omitted stage/link data in ordinary patches", async () => {
    updateApplication.mockResolvedValue({ id: userId, notes: "메모" });
    const response = await PATCH(new Request(`https://life-os.test/api/v1/career/applications/${userId}`, { method: "PATCH", headers: { origin: "https://life-os.test", "content-type": "application/json" }, body: JSON.stringify({ notes: "메모" }) }), { params: Promise.resolve({ applicationId: userId }) });
    expect(response.status).toBe(200);
    expect(updateApplication).toHaveBeenCalledWith(userId, userId, { notes: "메모" });
  });
});
