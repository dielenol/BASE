import { afterEach, describe, expect, it, vi } from "vitest";
const { create } = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("@/modules/auth/session", () => ({ requireUser: async () => ({ id: "owner", timeZone: "Asia/Seoul" }), AuthenticationError: class extends Error {} }));
vi.mock("@/modules/tasks/repository", () => ({ createTaskIdempotently: create, listTaskPage: vi.fn() }));
import { POST } from "@/app/api/v1/tasks/route";
afterEach(() => vi.clearAllMocks());
describe("account-bound offline replay API", () => {
  it("rejects a stale provider from a different signed-in account before writing", async () => {
    const response = await POST(new Request("http://localhost/api/v1/tasks", { method: "POST", headers: { "x-life-os-user-id": "other" }, body: JSON.stringify({ title: "다른 계정 작업" }) }));
    expect(response.status).toBe(401); expect((await response.json()).error).toBe("ACCOUNT_CHANGED"); expect(create).not.toHaveBeenCalled();
  });
  it("validates and passes the durable client request ID", async () => {
    create.mockResolvedValue({ id: "saved", title: "작업" });
    const clientRequestId = "f0000000-0000-4000-8000-000000000001";
    const response = await POST(new Request("http://localhost/api/v1/tasks", { method: "POST", headers: { "x-life-os-user-id": "owner" }, body: JSON.stringify({ title: "작업", clientRequestId }) }));
    expect(response.status).toBe(201); expect(create).toHaveBeenCalledWith("owner", expect.objectContaining({ clientRequestId, title: "작업" }), expect.any(Object));
  });
  it("rejects invalid keys and accepts legacy clients without one", async () => {
    const response = await POST(new Request("http://localhost/api/v1/tasks", { method: "POST", body: JSON.stringify({ title: "작업", clientRequestId: "invalid" }) }));
    expect(response.status).toBe(400); expect(create).not.toHaveBeenCalled();
    create.mockResolvedValue({ id: "saved", title: "작업" });
    expect((await POST(new Request("http://localhost/api/v1/tasks", { method: "POST", body: JSON.stringify({ title: "작업" }) }))).status).toBe(201);
  });
});
