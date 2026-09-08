import { describe, expect, it, vi } from "vitest";
import { accessOwnedResource, authorizeOwner } from "./owner-policy";
describe("Week 8 actual owner policy", () => {
  it.each([null, "bob"])(
    "denies %s before invoking data or model work",
    async (userId) => {
      const operation = vi.fn(async () => "saved");
      await expect(
        accessOwnedResource(async () => userId, "alice", operation),
      ).rejects.toThrow();
      expect(operation).not.toHaveBeenCalled();
    },
  );
  it("passes only the verified identity to the operation", async () => {
    const operation = vi.fn(async (userId: string) => userId);
    await expect(
      accessOwnedResource(async () => "alice", "alice", operation),
    ).resolves.toBe("alice");
    expect(operation).toHaveBeenCalledWith("alice");
  });
  it("fails closed without configured owner even for a logged-in session", () =>
    expect(() => authorizeOwner("alice", undefined)).toThrow("인증 설정 필요"));
});
