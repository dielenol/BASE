import { describe, expect, it } from "vitest";

import { WorkerHealthState } from "./health.js";

describe("WorkerHealthState scheduled scan freshness", () => {
  it("exposes a budget pause without losing liveness and requires a successful scan to resume", () => {
    const health = new WorkerHealthState("active", "revision", 720_000);
    const now = new Date("2026-08-17T00:00:00.000Z");
    health.setProcessState("RUNNING");
    health.setComponent("push", true);
    health.recordScan(now);
    health.pauseForBudget("budget_exhausted", new Date("2026-08-17T01:00:00.000Z"));
    expect(health.health()).toMatchObject({
      state: "RUNNING", budget: {
        paused: true, reason: "budget_exhausted", retryAt: "2026-08-17T01:00:00.000Z",
      },
    });
    expect(health.readiness(now).ready).toBe(false);
    health.clearBudgetPause();
    expect(health.readiness(now).ready).toBe(false);
    health.recordScan(now);
    expect(health.readiness(now).ready).toBe(true);
  });

  it("accepts a planned idle window but becomes unready after its two-minute grace", () => {
    const health = new WorkerHealthState("active", "revision", 720_000);
    const scannedAt = new Date("2026-08-17T00:00:00.000Z");
    health.setProcessState("RUNNING");
    health.setComponent("push", true);
    health.recordScan(scannedAt);
    health.scheduleScan(new Date("2026-08-17T01:00:00.000Z"));

    expect(health.readiness(new Date("2026-08-17T00:59:59.999Z")).ready).toBe(true);
    expect(health.readiness(new Date("2026-08-17T01:02:00.001Z")).ready).toBe(false);
  });

  it("does not keep an idle deadline after a wake scan resumes active work", () => {
    const health = new WorkerHealthState("active", "revision", 720_000);
    health.setProcessState("RUNNING");
    health.setComponent("push", true);
    health.recordScan(new Date("2026-08-17T00:00:00.000Z"));
    health.scheduleScan(new Date("2026-08-17T01:00:00.000Z"));
    health.recordScan(new Date("2026-08-17T00:01:00.000Z"));
    health.scheduleScan(new Date("2026-08-17T00:11:00.000Z"));

    expect(health.readiness(new Date("2026-08-17T00:12:59.999Z")).ready).toBe(true);
    expect(health.readiness(new Date("2026-08-17T00:13:00.001Z")).ready).toBe(false);
  });

  it("requires an actual successful scan and healthy dependencies during idle", () => {
    const health = new WorkerHealthState("active", "revision", 720_000);
    const now = new Date("2026-08-17T00:00:00.000Z");
    health.setProcessState("RUNNING");
    health.setComponent("push", true);
    health.scheduleScan(new Date("2026-08-17T01:00:00.000Z"));
    expect(health.readiness(now).ready).toBe(false);
    health.recordScan(now);
    health.scheduleScan(new Date("2026-08-17T01:00:00.000Z"));
    health.setComponent("database", false);
    expect(health.readiness(now).ready).toBe(false);
  });

  it("detects a missed exact due timer before the usual recovery deadline", () => {
    const health = new WorkerHealthState("active", "revision", 720_000);
    health.setProcessState("RUNNING");
    health.setComponent("push", true);
    health.recordScan(new Date("2026-08-17T00:00:00.000Z"));
    health.scheduleScan(new Date("2026-08-17T00:01:00.000Z"));
    expect(health.readiness(new Date("2026-08-17T00:03:00.001Z")).ready).toBe(false);
  });
});
