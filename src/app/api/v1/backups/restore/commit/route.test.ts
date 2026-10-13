import { afterEach, describe, expect, it, vi } from "vitest";
import { PublicHttpError } from "@/lib/errors";
const { restore, after, reconcile, wake } = vi.hoisted(() => ({ restore: vi.fn(), after: vi.fn(), reconcile: vi.fn(), wake: vi.fn() }));
vi.mock("next/server", () => ({ after }));
vi.mock("@/modules/auth/session", () => ({ requireUser: async () => ({ id: "owner" }), AuthenticationError: class extends Error {} }));
vi.mock("@/modules/backups/service", () => ({ restoreEncryptedBackup: restore }));
vi.mock("@/modules/notifications/wake", () => ({ scheduleWorkerWake: wake }));
vi.mock("@/modules/calendar/sync", () => ({ reconcileStaleCalendars: reconcile }));
import { POST } from "@/app/api/v1/backups/restore/commit/route";
afterEach(() => vi.clearAllMocks());
function request(includeRevision = true) {
  return new Request("http://localhost/api/v1/backups/restore/commit", { method: "POST", headers: {
    "x-restore-confirmation": "RESTORE", "x-backup-preview-sha256": "a".repeat(64), ...(includeRevision ? { "x-backup-preview-revision": "b".repeat(64) } : {}),
  }, body: "ciphertext" });
}
describe("backup restore production commit gate", () => {
  it("requires the reviewed current-data revision before starting a restore", async () => {
    const response = await POST(request(false));
    expect(response.status).toBe(400); expect(restore).not.toHaveBeenCalled(); expect(after).not.toHaveBeenCalled();
  });
  it("forwards the revision and wakes workers only after successful restoration", async () => {
    restore.mockResolvedValue({ restored: {} });
    expect((await POST(request())).status).toBe(200);
    expect(restore).toHaveBeenCalledWith("owner", "ciphertext", "a".repeat(64), "b".repeat(64)); expect(after).toHaveBeenCalledOnce();
    expect(reconcile).not.toHaveBeenCalled();
    await after.mock.calls[0][0]();
    expect(reconcile).toHaveBeenCalledWith("owner", 0); expect(wake).toHaveBeenCalledOnce();
  });
  it("returns stale-preview conflict without waking workers", async () => {
    restore.mockRejectedValue(new PublicHttpError(409, "BACKUP_PREVIEW_STALE", "다시 미리보기를 실행하세요."));
    const response = await POST(request());
    expect(response.status).toBe(409); expect((await response.json()).error).toBe("BACKUP_PREVIEW_STALE"); expect(after).not.toHaveBeenCalled();
  });
});
