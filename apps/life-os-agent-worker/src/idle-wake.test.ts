import { getEventListeners } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WorkerConfig } from "./config.js";
import { ControlRequestError, createControlClient, type ControlClient } from "./control-client.js";
import type { AgentJob } from "./contracts.js";
import { runSupervisor, type SupervisorState } from "./supervisor.js";
import { createDurableWakeSignal, createWakeSignal, IDLE_POLL_MS } from "./wake-signal.js";

const config: WorkerConfig = { authMode: "api-key", codexHome: "/tmp/idle-agent-test", baseUrl: "https://base.example", secret: "worker-secret-".repeat(3), workerId: "test-worker", apiKey: "test-key", port: 3003 };
const state = (): SupervisorState => ({ stopping: false, controlHealthy: false, active: false });
const client = (): ControlClient => ({ queueIdle: true, claim: vi.fn(async () => null), heartbeat: vi.fn(async () => true), complete: vi.fn(async () => {}), fail: vi.fn(async () => {}) });
const result = { summary: "완료", recommendations: [], safetyWarnings: [], sourceIds: [], actionIds: [] };
afterEach(() => { vi.useRealTimers(); });

describe("negotiated monthly idle policy", () => {
  it("requires protocol 2 and never falls back to a five second legacy loop", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ job: null }))
      .mockResolvedValueOnce(Response.json({ job: null, wakeProtocol: 2, queueIdle: true, idlePollMs: IDLE_POLL_MS }));
    const control = createControlClient(config, fetcher);
    await expect(control.claim()).rejects.toMatchObject({ status: 426 });
    expect(control.idlePollMs).toBe(IDLE_POLL_MS);
    expect(await control.claim()).toBeNull();
    expect(new Headers(fetcher.mock.calls[0]![1]!.headers).get("x-agent-wake-protocol")).toBe("2");
  });
  it("preserves status and Retry-After for numeric and HTTP-date responses", async () => {
    const now = Date.now(); vi.spyOn(Date, "now").mockReturnValue(now);
    for (const value of ["3600", new Date(now + 3600000).toUTCString()]) {
      const control = createControlClient(config, vi.fn(async () => new Response(null, { status: 503, headers: { "retry-after": value } })));
      try { await control.claim(); throw new Error("expected rejection"); } catch (error) {
        expect(error).toBeInstanceOf(ControlRequestError);
        expect((error as ControlRequestError).status).toBe(503);
        expect((error as ControlRequestError).retryAfterMs).toBeGreaterThanOrEqual(3599000);
        expect((error as ControlRequestError).retryAfterMs).toBeLessThanOrEqual(3600000);
      }
    }
    vi.restoreAllMocks();
  });
  it("makes at most 744 claims over 31 idle days, including startup", async () => {
    vi.useFakeTimers(); const control = client(); const shutdown = new AbortController();
    const running = runSupervisor(config, control, shutdown.signal, state(), undefined, async () => true);
    await vi.advanceTimersByTimeAsync(31 * 24 * IDLE_POLL_MS - 1);
    expect(control.claim).toHaveBeenCalledTimes(744);
    shutdown.abort(); await running;
    expect(vi.getTimerCount()).toBe(0);
  });
  it("uses exponential outage backoff and wakes cannot bypass a quota retry floor", async () => {
    vi.useFakeTimers(); const control = client(); const shutdown = new AbortController(); const wake = createWakeSignal();
    control.claim = vi.fn().mockRejectedValueOnce(new Error("offline")).mockRejectedValueOnce(new Error("offline"))
      .mockRejectedValueOnce(new ControlRequestError(503, IDLE_POLL_MS)).mockResolvedValue(null);
    const running = runSupervisor(config, control, shutdown.signal, state(), undefined, async () => true, wake);
    await vi.advanceTimersByTimeAsync(0); wake.wake();
    await vi.advanceTimersByTimeAsync(29999); expect(control.claim).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1); expect(control.claim).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(60000); expect(control.claim).toHaveBeenCalledTimes(3);
    wake.wake(); await vi.advanceTimersByTimeAsync(IDLE_POLL_MS - 1); expect(control.claim).toHaveBeenCalledTimes(3);
    shutdown.abort(); await running; expect(vi.getTimerCount()).toBe(0);
  });
  it.each([
    [401, 0, 15 * 60_000], [403, 0, 15 * 60_000], [426, 0, 15 * 60_000],
    [429, 0, 15 * 60_000], [503, IDLE_POLL_MS, IDLE_POLL_MS],
  ])("exposes the actual retry deadline for %s and keeps admission closed through a deferred successful claim", async (status, retryAfterMs, floor) => {
    vi.useFakeTimers(); const control = client(); const shutdown = new AbortController(); const wake = createWakeSignal(); const supervisor = state();
    const started = Date.now(); let revalidate!: (job: AgentJob | null) => void;
    control.claim = vi.fn().mockRejectedValueOnce(new ControlRequestError(status, retryAfterMs))
      .mockImplementationOnce(() => new Promise<AgentJob | null>((resolve) => { revalidate = resolve; })).mockResolvedValue(null);
    const running = runSupervisor(config, control, shutdown.signal, supervisor, undefined, async () => true, wake);
    await vi.advanceTimersByTimeAsync(0);
    expect(supervisor.controlHealthy).toBe(false); expect(supervisor.retryNotBefore).toBe(started + floor);
    wake.wake(); await vi.advanceTimersByTimeAsync(floor - 1);
    expect(control.claim).toHaveBeenCalledOnce(); expect(supervisor.controlHealthy).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(control.claim).toHaveBeenCalledTimes(2); expect(supervisor.controlHealthy).toBe(false);
    // Reaching the deadline does not grant admission before auth/claim succeeds.
    expect(supervisor.retryNotBefore).toBe(started + floor);
    wake.wake(); await vi.advanceTimersByTimeAsync(0); expect(control.claim).toHaveBeenCalledTimes(2);
    revalidate(null); await vi.advanceTimersByTimeAsync(0);
    expect(supervisor.controlHealthy).toBe(true); expect(supervisor.retryNotBefore).toBeUndefined();
    shutdown.abort(); await running;
    expect(supervisor.controlHealthy).toBe(false); expect(supervisor.retryNotBefore).toBeUndefined(); expect(vi.getTimerCount()).toBe(0);
  });
  it("publishes an auth retry floor without any claim and removes stale admission state on shutdown", async () => {
    vi.useFakeTimers(); const control = client(); const shutdown = new AbortController(); const supervisor = state(); const started = Date.now();
    const running = runSupervisor(config, control, shutdown.signal, supervisor, undefined, async () => false);
    await vi.advanceTimersByTimeAsync(0);
    expect(supervisor.retryNotBefore).toBe(started + 15 * 60_000); expect(control.claim).not.toHaveBeenCalled();
    shutdown.abort(); await running;
    expect(supervisor).toEqual({ stopping: true, controlHealthy: false, active: false }); expect(vi.getTimerCount()).toBe(0);
  });
  it("backs off a continuously unavailable idle control plane to at most one hourly request", async () => {
    vi.useFakeTimers(); const control = client(); const shutdown = new AbortController();
    control.claim = vi.fn().mockRejectedValue(new Error("offline"));
    const running = runSupervisor(config, control, shutdown.signal, state(), undefined, async () => true);
    await vi.advanceTimersByTimeAsync(31 * 24 * IDLE_POLL_MS - 1);
    expect(vi.mocked(control.claim).mock.calls.length).toBeLessThanOrEqual(752);
    shutdown.abort(); await running; expect(vi.getTimerCount()).toBe(0);
  });
  it("does not lose a wake received while a claim is in flight", async () => {
    vi.useFakeTimers(); const control = client(); const shutdown = new AbortController(); const wake = createWakeSignal();
    let release!: () => void;
    control.claim = vi.fn().mockImplementationOnce(() => new Promise<null>((resolve) => { release = () => resolve(null); })).mockResolvedValue(null);
    const running = runSupervisor(config, control, shutdown.signal, state(), undefined, async () => true, wake);
    await vi.advanceTimersByTimeAsync(0); await wake.persist(); wake.wake(); release();
    await vi.advanceTimersByTimeAsync(0); expect(control.claim).toHaveBeenCalledTimes(2);
    shutdown.abort(); await running;
  });
  it("limits missing auth checks to a fifteen minute retry floor", async () => {
    vi.useFakeTimers(); const control = client(); const shutdown = new AbortController(); const auth = vi.fn(async () => false);
    const running = runSupervisor(config, control, shutdown.signal, state(), undefined, auth);
    await vi.advanceTimersByTimeAsync(15 * 60000 - 1); expect(auth).toHaveBeenCalledOnce(); expect(control.claim).not.toHaveBeenCalled();
    shutdown.abort(); await running;
  });
  it("drains jobs immediately, retries a nonempty unclaimable queue after thirty seconds", async () => {
    vi.useFakeTimers(); const control = client(); const shutdown = new AbortController();
    const job: AgentJob = { id: "run", userId: "user", generation: 1, deadlineAt: new Date(Date.now() + 180000).toISOString(), context: {}, toolToken: "token", mcpUrl: "https://base.example/api/agent/mcp" };
    control.claim = vi.fn().mockResolvedValueOnce(job).mockResolvedValue(null); Object.assign(control, { queueIdle: false });
    const running = runSupervisor(config, control, shutdown.signal, state(), async () => result, async () => true);
    await vi.advanceTimersByTimeAsync(0); expect(control.claim).toHaveBeenCalledTimes(2); expect(control.complete).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(30000); expect(control.claim).toHaveBeenCalledTimes(3);
    shutdown.abort(); await running;
  });
  it("cleans the interruptible idle timer and abort listener", async () => {
    vi.useFakeTimers(); const wake = createWakeSignal(); const shutdown = new AbortController();
    const waiting = wake.wait(IDLE_POLL_MS, shutdown.signal); expect(getEventListeners(shutdown.signal, "abort")).toHaveLength(1);
    wake.wake(); await waiting; expect(getEventListeners(shutdown.signal, "abort")).toHaveLength(0); expect(vi.getTimerCount()).toBe(0);
  });
});

describe("durable wake delivery", () => {
  it("survives ACK loss/restart and does not clear a new wake received during a claim", async () => {
    const directory = await mkdtemp(join(tmpdir(), "agent-wake-"));
    try {
      let wake = await createDurableWakeSignal(directory);
      await wake.persist(); // Simulate crash after fsync, before the HTTP ACK reaches the caller.
      wake = await createDurableWakeSignal(directory);
      expect(wake.epoch()).toBe(1);
      const epoch = wake.epoch(); await wake.persist(); await wake.clear(epoch);
      const path = join(directory, "base-worker", "wake.json");
      expect(JSON.parse(await readFile(path, "utf8"))).toEqual({ protocol: 2, epoch: 2, pending: true });
      const control = client(); const shutdown = new AbortController();
      control.claim = vi.fn(async () => { shutdown.abort(); return null; });
      await runSupervisor(config, control, shutdown.signal, state(), undefined, async () => true, await createDurableWakeSignal(directory));
      expect(control.claim).toHaveBeenCalledOnce();
      expect(JSON.parse(await readFile(path, "utf8"))).toEqual({ protocol: 2, epoch: 2, pending: false });
    } finally { await rm(directory, { recursive: true, force: true }); }
  });
});
