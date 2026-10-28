import { describe, expect, it, vi } from "vitest";

import { createBackgroundBudgetGuard } from "./resource-budget";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const START = Date.parse("2026-10-01T00:00:00Z");
const END = START + 31 * DAY;
const configuration = {
  databaseUrl: "postgresql://private-user:private-password@ep-test-pooler.us-east-1.aws.neon.tech/database",
  apiKey: "private-api-key",
  projectId: "test-project",
};

function fixture() {
  let now = START + 15 * DAY;
  const project: Record<string, unknown> = {
    id: "test-project", compute_time_seconds: 0,
    consumption_period_start: new Date(START).toISOString(),
    consumption_period_end: new Date(END).toISOString(),
  };
  const endpoint: Record<string, unknown> = {
    id: "ep-test", project_id: "test-project", host: "ep-test.us-east-1.aws.neon.tech",
    autoscaling_limit_max_cu: 0.25, disabled: false, suspend_timeout_seconds: 300,
  };
  const endpoints = [endpoint];
  const fetcher = vi.fn<typeof fetch>(async (input) => Response.json(String(input).endsWith("/endpoints")
    ? { endpoints } : { project }));
  return {
    project, endpoint, endpoints, fetcher,
    clock: () => now,
    setNow: (value: number) => { now = value; },
    guard: createBackgroundBudgetGuard(configuration, { fetch: fetcher, now: () => now }),
  };
}

describe("background Neon compute budget", () => {
  it.each(["localhost", "127.0.0.1", "[::1]"])("allows only explicit local loopback %s without API configuration", async (host) => {
    const fetcher = vi.fn<typeof fetch>();
    const guard = createBackgroundBudgetGuard({ databaseUrl: `postgres://user:password@${host}/db` }, { fetch: fetcher });
    expect(await guard()).toEqual({ allowed: true, reason: "local", retryAfterMs: 0 });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it.each([configuration.databaseUrl, "postgres://localhost.example/db", "postgres://127.0.0.2/db", "invalid-url"])("fails closed without API credentials for %s", async (databaseUrl) => {
    const fetcher = vi.fn<typeof fetch>();
    const guard = createBackgroundBudgetGuard({ databaseUrl }, { fetch: fetcher });
    expect(await guard()).toMatchObject({ allowed: false, reason: "configuration_missing" });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("requests project and endpoint metrics with bounded authenticated calls and accepts pooled host matching", async () => {
    const f = fixture();
    expect(await f.guard()).toMatchObject({ allowed: true, reason: "within_budget", usedCuHours: 0, limitCuHours: 70 * 16 / 31 });
    expect(f.fetcher.mock.calls.map(([input]) => input)).toEqual([
      "https://console.neon.tech/api/v2/projects/test-project",
      "https://console.neon.tech/api/v2/projects/test-project/endpoints",
    ]);
    for (const [, options] of f.fetcher.mock.calls) {
      expect(options?.headers).toMatchObject({ Authorization: "Bearer private-api-key" });
      expect(options?.signal).toBeInstanceOf(AbortSignal);
    }
  });

  it("reserves all endpoints' maximum CU for the metrics lag and cache interval", async () => {
    const f = fixture();
    f.setNow(END - MINUTE);
    f.project.compute_time_seconds = 68 * 3_600;
    f.endpoints.push({ ...f.endpoint, id: "ep-second", host: "ep-second.neon.tech", autoscaling_limit_max_cu: 2, disabled: true });
    expect(await f.guard()).toMatchObject({ allowed: false, reason: "budget_exhausted", retryAfterMs: 60 * MINUTE, usedCuHours: 68, limitCuHours: 70 });
  });

  it("enforces the daily allowance before the monthly ceiling", async () => {
    const f = fixture();
    f.setNow(START);
    f.project.compute_time_seconds = 2 * 3_600;
    expect(await f.guard()).toMatchObject({ allowed: false, reason: "budget_exhausted", retryAfterMs: 5 * MINUTE, limitCuHours: 70 / 31 });
  });

  it.each([undefined, null, -1, "100", Number.NaN, Number.POSITIVE_INFINITY])("denies invalid compute metrics %s", async (value) => {
    const f = fixture();
    f.project.compute_time_seconds = value;
    expect(await f.guard()).toMatchObject({ allowed: false, reason: "usage_unavailable" });
  });

  it.each(["id", "host", "autoscaling_limit_max_cu", "disabled", "suspend_timeout_seconds"])("denies missing endpoint field %s", async (field) => {
    const f = fixture();
    delete f.endpoint[field];
    expect(await f.guard()).toMatchObject({ allowed: false, reason: "usage_unavailable" });
  });

  it.each([-1, 301, 3600])("does not automatically wake endpoints with unsafe suspension timeout %s", async (timeout) => {
    const f = fixture();
    f.endpoint.suspend_timeout_seconds = timeout;
    expect(await f.guard()).toMatchObject({ allowed: false, reason: "configuration_unsafe" });
  });

  it("accepts Neon's Free plan default suspension timeout", async () => {
    const f = fixture();
    f.endpoint.suspend_timeout_seconds = 0;
    expect(await f.guard()).toMatchObject({ allowed: true });
    expect(f.fetcher).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ cache: "no-store", redirect: "error" }));
  });

  it.each(["project", "endpoint", "database_host"])("denies mismatched %s identity", async (target) => {
    const f = fixture();
    if (target === "project") f.project.id = "other-project";
    if (target === "endpoint") f.endpoint.project_id = "other-project";
    if (target === "database_host") f.endpoint.host = "ep-other.neon.tech";
    expect(await f.guard()).toMatchObject({ allowed: false, reason: "project_mismatch" });
  });

  it.each(["before", "after", "invalid", "too_long", "too_short"])("denies %s consumption periods", async (state) => {
    const f = fixture();
    if (state === "before") f.setNow(START - 1);
    if (state === "after") f.setNow(END);
    if (state === "invalid") f.project.consumption_period_start = "invalid";
    if (state === "too_long") f.project.consumption_period_end = new Date(START + 33 * DAY).toISOString();
    if (state === "too_short") f.project.consumption_period_start = new Date(f.clock() - MINUTE).toISOString();
    if (state === "too_short") f.project.consumption_period_end = new Date(f.clock() + MINUTE).toISOString();
    expect(await f.guard()).toMatchObject({ allowed: false, reason: "usage_unavailable" });
  });

  it.each(["2026-09-31T00:00:00Z", "2026-10-01T24:00:00Z", "2026-10-01T00:00:00", "2026-10-01"])("denies non-ISO or normalized invalid timestamps %s", async (start) => {
    const f = fixture();
    f.project.consumption_period_start = start;
    expect(await f.guard()).toMatchObject({ allowed: false, reason: "usage_unavailable" });
  });

  it("denies empty endpoints and invalid maximum CU values", async () => {
    const empty = fixture();
    empty.endpoints.length = 0;
    expect(await empty.guard()).toMatchObject({ allowed: false, reason: "usage_unavailable" });
    for (const value of [0, -1, "0.25", Number.POSITIVE_INFINITY]) {
      const f = fixture();
      f.endpoint.autoscaling_limit_max_cu = value;
      expect(await f.guard()).toMatchObject({ allowed: false, reason: "usage_unavailable" });
    }
  });

  it("deduplicates concurrent inspections and refreshes successful metrics after five minutes", async () => {
    const f = fixture();
    const decisions = await Promise.all(Array.from({ length: 50 }, () => f.guard()));
    expect(decisions.every((decision) => decision.allowed)).toBe(true);
    expect(f.fetcher).toHaveBeenCalledTimes(2);
    decisions[0].allowed = false;
    f.setNow(f.clock() + 5 * MINUTE - 1);
    expect((await f.guard()).allowed).toBe(true);
    expect(f.fetcher).toHaveBeenCalledTimes(2);
    f.setNow(f.clock() + 1);
    await f.guard();
    expect(f.fetcher).toHaveBeenCalledTimes(4);
  });

  it.each(["http", "exception", "json"])("caches %s failures for one minute without exposing secrets", async (failure) => {
    const f = fixture();
    const sensitive = `${configuration.databaseUrl} ${configuration.apiKey}`;
    if (failure === "http") f.fetcher.mockResolvedValue(new Response(sensitive, { status: 401 }));
    if (failure === "exception") f.fetcher.mockRejectedValue(new Error(sensitive));
    if (failure === "json") f.fetcher.mockResolvedValue(new Response(sensitive, { status: 200 }));
    const decision = await f.guard();
    expect(decision).toEqual({ allowed: false, reason: "usage_unavailable", retryAfterMs: MINUTE });
    expect(JSON.stringify(decision)).not.toContain("private");
    f.setNow(f.clock() + MINUTE - 1);
    await f.guard();
    expect(f.fetcher).toHaveBeenCalledTimes(2);
    f.setNow(f.clock() + 1);
    await f.guard();
    expect(f.fetcher).toHaveBeenCalledTimes(4);
  });

  it("invalidates cached metrics at period rollover and reads the reset usage", async () => {
    const f = fixture();
    f.setNow(END - MINUTE);
    f.project.compute_time_seconds = 70 * 3_600;
    expect((await f.guard()).allowed).toBe(false);
    f.setNow(END);
    f.project.compute_time_seconds = 0;
    f.project.consumption_period_start = new Date(END).toISOString();
    f.project.consumption_period_end = new Date(END + 30 * DAY).toISOString();
    expect(await f.guard()).toMatchObject({ allowed: true, limitCuHours: 70 / 30, usedCuHours: 0 });
    expect(f.fetcher).toHaveBeenCalledTimes(4);
  });

  it("paces minute-by-minute automatic work over 31 days and preserves the monthly reserve", async () => {
    const f = fixture();
    let consumed = 0;
    let deniedMinutes = 0;
    for (let minute = 0; minute < 31 * 24 * 60; minute += 1) {
      f.setNow(START + minute * MINUTE);
      f.project.compute_time_seconds = consumed * 3_600;
      const decision = await f.guard();
      if (decision.allowed) consumed += 0.25 / 60;
      else deniedMinutes += 1;
      const dailyCap = 70 * (Math.floor(minute / (24 * 60)) + 1) / 31;
      expect(consumed).toBeLessThan(dailyCap);
    }
    expect(consumed).toBeGreaterThan(69);
    expect(consumed).toBeLessThan(70);
    expect(deniedMinutes).toBeGreaterThan(10_000);
    expect(f.fetcher).toHaveBeenCalledTimes(2 * 31 * 24 * 12);
  }, 20_000);
});
