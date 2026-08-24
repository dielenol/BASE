import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  after: vi.fn(),
  requireUser: vi.fn(),
  createSchedule: vi.fn(),
  updateSchedule: vi.fn(),
  deleteSchedule: vi.fn(),
  acknowledge: vi.fn(),
  clearAcknowledgement: vi.fn(),
  wake: vi.fn(),
}));

vi.mock("next/server", () => ({ after: mocks.after }));
vi.mock("@/modules/auth/session", () => ({
  AuthenticationError: class AuthenticationError extends Error {},
  requireUser: mocks.requireUser,
}));
vi.mock("@/modules/notifications/repository", () => ({
  createTodayDigestSchedule: mocks.createSchedule,
  updateTodayDigestSchedule: mocks.updateSchedule,
  deleteTodayDigestSchedule: mocks.deleteSchedule,
  acknowledgeTodayDigest: mocks.acknowledge,
  clearTodayDigestAcknowledgement: mocks.clearAcknowledgement,
}));
vi.mock("@/modules/notifications/wake", () => ({
  scheduleWorkerWake: mocks.wake,
}));

import {
  DELETE as deleteScheduleRoute,
  PUT as updateScheduleRoute,
} from "@/app/api/v1/notifications/digest-schedules/[scheduleId]/route";
import { POST as createScheduleRoute } from "@/app/api/v1/notifications/digest-schedules/route";
import {
  DELETE as clearAcknowledgementRoute,
  POST as acknowledgeRoute,
} from "@/app/api/v1/notifications/today/acknowledge/route";

const scheduleId = "09c4fa7f-98ef-48b3-a7f9-ae86436b406f";
const jobId = "93bb1a11-08e1-43d6-b302-510414e04a67";
const scheduleInput = {
  localTime: "14:35",
  enabled: true,
  onlyIfUnacknowledged: true,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue({ id: "user-1" });
  mocks.createSchedule.mockResolvedValue({ id: scheduleId, ...scheduleInput });
  mocks.updateSchedule.mockResolvedValue({ id: scheduleId, ...scheduleInput });
  mocks.deleteSchedule.mockResolvedValue({ id: scheduleId, ...scheduleInput });
  mocks.acknowledge.mockResolvedValue({
    localDate: "2026-08-24",
    acknowledgedAt: new Date("2026-08-24T01:00:00.000Z"),
  });
  mocks.clearAcknowledgement.mockResolvedValue({ localDate: "2026-08-24" });
});

describe("notification digest schedule routes", () => {
  it("creates, updates and deletes an owned schedule and requests a worker wake", async () => {
    const createResponse = await createScheduleRoute(jsonRequest(
      "/api/v1/notifications/digest-schedules",
      "POST",
      scheduleInput,
    ));
    expect(createResponse.status).toBe(201);
    expect(await createResponse.json()).toEqual({
      schedule: { id: scheduleId, ...scheduleInput },
    });

    const context = { params: Promise.resolve({ scheduleId }) } as never;
    const updateResponse = await updateScheduleRoute(
      jsonRequest(
        `/api/v1/notifications/digest-schedules/${scheduleId}`,
        "PUT",
        scheduleInput,
      ),
      context,
    );
    expect(updateResponse.status).toBe(200);
    expect(mocks.updateSchedule).toHaveBeenCalledWith(
      "user-1",
      scheduleId,
      scheduleInput,
    );

    const deleteResponse = await deleteScheduleRoute(
      request(`/api/v1/notifications/digest-schedules/${scheduleId}`, "DELETE"),
      context,
    );
    expect(deleteResponse.status).toBe(204);
    expect(mocks.deleteSchedule).toHaveBeenCalledWith("user-1", scheduleId);
    expect(mocks.after).toHaveBeenCalledTimes(3);
    expect(mocks.after).toHaveBeenCalledWith(mocks.wake);
  });

  it("rejects a cross-origin schedule mutation before authentication", async () => {
    const response = await createScheduleRoute(new Request(
      "https://life.test/api/v1/notifications/digest-schedules",
      {
        method: "POST",
        headers: { origin: "https://attacker.test", "content-type": "application/json" },
        body: JSON.stringify(scheduleInput),
      },
    ));
    expect(response.status).toBe(401);
    expect(mocks.requireUser).not.toHaveBeenCalled();
    expect(mocks.createSchedule).not.toHaveBeenCalled();
  });
});

describe("Today acknowledgement route", () => {
  it("accepts an optional notification job and returns the acknowledgement contract", async () => {
    const response = await acknowledgeRoute(jsonRequest(
      "/api/v1/notifications/today/acknowledge",
      "POST",
      { notificationJobId: jobId },
    ));
    expect(response.status).toBe(200);
    expect(mocks.acknowledge).toHaveBeenCalledWith("user-1", {
      notificationJobId: jobId,
    });
    expect(await response.json()).toEqual({
      acknowledgement: {
        localDate: "2026-08-24",
        acknowledgedAt: "2026-08-24T01:00:00.000Z",
      },
    });
  });

  it("accepts an empty POST body and clears today's acknowledgement", async () => {
    const acknowledgeResponse = await acknowledgeRoute(request(
      "/api/v1/notifications/today/acknowledge",
      "POST",
    ));
    expect(acknowledgeResponse.status).toBe(200);
    expect(mocks.acknowledge).toHaveBeenCalledWith("user-1", {});

    const clearResponse = await clearAcknowledgementRoute(request(
      "/api/v1/notifications/today/acknowledge",
      "DELETE",
    ));
    expect(await clearResponse.json()).toEqual({
      acknowledgement: null,
      localDate: "2026-08-24",
    });
  });
});

function jsonRequest(pathname: string, method: string, body: unknown) {
  return new Request(`https://life.test${pathname}`, {
    method,
    headers: { origin: "https://life.test", "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function request(pathname: string, method: string) {
  return new Request(`https://life.test${pathname}`, {
    method,
    headers: { origin: "https://life.test" },
  });
}
