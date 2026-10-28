import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PublicHttpError } from "@/lib/errors";

const mocks = vi.hoisted(() => ({ budget: vi.fn(), verify: vi.fn(), find: vi.fn(), sync: vi.fn(), mutations: vi.fn(), backups: vi.fn(), manualBackup: vi.fn(), after: vi.fn(), wake: vi.fn() }));
vi.mock("next/server", () => ({ after: mocks.after }));
vi.mock("@/lib/background-budget", () => ({ requireBackgroundBudget: mocks.budget }));
vi.mock("@/modules/auth/session", () => ({ AuthenticationError: class extends Error {}, requireUser: async () => ({ id: "owner" }) }));
vi.mock("@/modules/calendar/sync", () => ({ findActiveChannel: mocks.find, syncCalendar: mocks.sync, reconcileAllCalendars: vi.fn() }));
vi.mock("@/modules/calendar/watch", () => ({ verifyWebhookToken: mocks.verify, reconcileCalendarWatches: vi.fn() }));
vi.mock("@/modules/calendar/mutations", () => ({ processCalendarMutationQueue: mocks.mutations }));
vi.mock("@/modules/notifications/repository", () => ({ getNotificationDispatchOwner: vi.fn() }));
vi.mock("@/modules/notifications/push", () => ({ sendDueNotifications: vi.fn() }));
vi.mock("@/modules/notifications/wake", () => ({ scheduleWorkerWake: mocks.wake }));
vi.mock("@/modules/tasks/recurrence", () => ({ generateAllRecurringTasks: vi.fn() }));
vi.mock("@/modules/backups/service", () => ({ runAllBackups: mocks.backups, runEncryptedBackup: mocks.manualBackup }));

import { POST as webhook } from "@/app/api/v1/calendar/webhook/route";
import { GET as reconcile } from "@/app/api/v1/calendar/reconcile/route";
import { GET as scheduledBackup, POST as manualBackup } from "@/app/api/v1/backups/run/route";

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("CRON_SECRET", "test-cron-secret");
  mocks.verify.mockReturnValue(true);
  mocks.budget.mockRejectedValue(new PublicHttpError(503, "BACKGROUND_BUDGET_PAUSED", "paused", { reason: "budget_exhausted" }, 300));
});

afterEach(() => vi.unstubAllEnvs());

describe("automatic database work respects the direct-use reserve", () => {
  it("rejects scheduled work before its first database operation", async () => {
    const request = new Request("https://life-os.test/api", { headers: { authorization: "Bearer test-cron-secret" } });
    for (const run of [reconcile, scheduledBackup]) {
      const response = await run(request);
      expect(response.status).toBe(503);
      expect(response.headers.get("retry-after")).toBe("300");
    }
    expect(mocks.mutations).not.toHaveBeenCalled(); expect(mocks.backups).not.toHaveBeenCalled(); expect(mocks.after).not.toHaveBeenCalled();
  });
  it("does not look up a webhook channel while automatic work is paused", async () => {
    const response = await webhook(new Request("https://life-os.test/api", { method: "POST", headers: { "x-goog-channel-id": "channel", "x-goog-resource-id": "resource", "x-goog-channel-token": "valid" } }));
    expect(response.status).toBe(503); expect(mocks.find).not.toHaveBeenCalled(); expect(mocks.sync).not.toHaveBeenCalled(); expect(mocks.after).not.toHaveBeenCalled();
  });
  it("uses automatic recovery for webhooks and keeps skipped work from waking the worker", async () => {
    mocks.budget.mockResolvedValue(undefined);
    mocks.find.mockResolvedValue({ userId: "owner", externalCalendarId: "calendar" });
    mocks.sync.mockResolvedValue({ skipped: true, reason: "retry_cooldown" });
    const response = await webhook(new Request("https://life-os.test/api", { method: "POST", headers: { "x-goog-channel-id": "channel", "x-goog-resource-id": "resource", "x-goog-channel-token": "valid" } }));
    expect(response.status).toBe(204);
    await mocks.after.mock.calls[0][0]();
    expect(mocks.sync).toHaveBeenCalledWith("owner", "calendar", false, { automatic: true });
    expect(mocks.wake).not.toHaveBeenCalled();
  });
  it("checks scheduler authorization before consulting the management API", async () => {
    expect((await reconcile(new Request("https://life-os.test/api"))).status).toBe(401);
    expect(mocks.budget).not.toHaveBeenCalled();
  });
  it("keeps an explicit manual backup usable even while the automatic budget is exhausted", async () => {
    mocks.manualBackup.mockResolvedValue({ id: "backup" });
    const response = await manualBackup(new Request("https://life-os.test/api", { method: "POST" }));
    expect(response.status).toBe(201); expect(mocks.manualBackup).toHaveBeenCalledWith("owner"); expect(mocks.budget).not.toHaveBeenCalled();
  });
});
