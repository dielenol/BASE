import { getEventListeners } from "node:events";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WorkerConfig } from "./config.js";
import { createControlClient, type ControlClient } from "./control-client.js";
import type { AgentJob } from "./contracts.js";
import { runSupervisor, type SupervisorState } from "./supervisor.js";
import { createWakeSignal } from "./wake-signal.js";

const config: WorkerConfig = { authMode: "api-key", codexHome: "/tmp/idle-agent-test", baseUrl: "https://base.example", secret: "worker-secret-".repeat(3), workerId: "test-worker", apiKey: "test-key", port: 3003 };
const state = (): SupervisorState => ({ stopping: false, controlHealthy: false, active: false });
const client = (idlePollMs = 360_000): ControlClient => ({ idlePollMs, claim: vi.fn(async () => null), heartbeat: vi.fn(async () => true), complete: vi.fn(async () => {}), fail: vi.fn(async () => {}) });
const job = (): AgentJob => ({ id: "run-1", userId: "user-1", generation: 1, deadlineAt: new Date(Date.now() + 180_000).toISOString(), context: { tasks: [] }, toolToken: "job-token", mcpUrl: "https://base.example/api/agent/mcp" });
const result = { summary: "완료", recommendations: [], safetyWarnings: [], sourceIds: [], actionIds: [] };

afterEach(() => { vi.useRealTimers(); });

describe("idle response compatibility", () => {
  it("announces wake support only on claims and resets omitted, invalid and failed responses to five seconds", async () => {
    const responses: unknown[] = [{ job: null, idlePollMs: 360_000 }, { job: null }, { job: null, idlePollMs: 360_000 }, { job: null, idlePollMs: 360_001 },
      { job: null, idlePollMs: 4999 }, { job: null, idlePollMs: "360000" }, { job: null, idlePollMs: 10_000.5 }, { job: null, idlePollMs: null },
      { job: job(), idlePollMs: 360_000 }, { job: null, idlePollMs: 360_000 }, {}];
    const fetcher = vi.fn<typeof fetch>(async () => Response.json(responses.shift()));
    const control = createControlClient(config, fetcher);
    for (const expected of [360_000, 5000, 360_000, 5000, 5000, 5000, 5000, 5000, 5000, 360_000]) {
      await control.claim();
      expect(control.idlePollMs).toBe(expected);
    }
    await expect(control.claim()).rejects.toThrow("RUNTIME_FAILED");
    expect(control.idlePollMs).toBe(5000);
    const claimHeaders = fetcher.mock.calls[0]![1]!.headers as Record<string, string>;
    expect(claimHeaders["x-agent-wake-capable"]).toBe("1");
    fetcher.mockImplementation(async () => Response.json({ continue: true }));
    await control.heartbeat(job());
    expect(fetcher.mock.lastCall![1]!.headers).not.toHaveProperty("x-agent-wake-capable");
  });
});

describe("interruptible idle supervisor", () => {
  it("releases the idle timer and abort listener on wake and shutdown", async () => {
    vi.useFakeTimers();
    const wake = createWakeSignal(); const shutdown = new AbortController();
    let waiting = wake.wait(360_000, shutdown.signal);
    expect(getEventListeners(shutdown.signal, "abort")).toHaveLength(1);
    wake.wake(); await waiting;
    expect(getEventListeners(shutdown.signal, "abort")).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
    waiting = wake.wait(360_000, shutdown.signal);
    shutdown.abort(); await waiting;
    expect(getEventListeners(shutdown.signal, "abort")).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
  });
  it("polls after six minutes only on an empty negotiated response and interrupts the wait on wake", async () => {
    vi.useFakeTimers();
    const control = client(); const shutdown = new AbortController(); const wake = createWakeSignal(); const status = state();
    const running = runSupervisor(config, control, shutdown.signal, status, undefined, async () => true, wake);
    await vi.advanceTimersByTimeAsync(0);
    expect(control.claim).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(359_999);
    expect(control.claim).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(control.claim).toHaveBeenCalledTimes(2);
    wake.wake();
    await vi.advanceTimersByTimeAsync(0);
    expect(control.claim).toHaveBeenCalledTimes(3);
    shutdown.abort();
    await running;
    expect(status.stopping).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
  it.each([undefined, 4999, 360_001, NaN, 5000.5])("falls back to five seconds for missing or invalid interval %s", async (interval) => {
    vi.useFakeTimers();
    const control = client();
    if (interval === undefined) delete (control as { idlePollMs?: number }).idlePollMs;
    else Object.assign(control, { idlePollMs: interval });
    const shutdown = new AbortController();
    const running = runSupervisor(config, control, shutdown.signal, state(), undefined, async () => true);
    await vi.advanceTimersByTimeAsync(4999);
    expect(control.claim).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(control.claim).toHaveBeenCalledTimes(2);
    shutdown.abort(); await running;
  });
  it("retains five-second retries after a claim failure even if the previous interval was long", async () => {
    vi.useFakeTimers();
    const control = client(); const shutdown = new AbortController(); const wake = createWakeSignal(); const status = state();
    control.claim = vi.fn().mockResolvedValueOnce(null).mockRejectedValueOnce(new Error("offline")).mockResolvedValue(null);
    const running = runSupervisor(config, control, shutdown.signal, status, undefined, async () => true, wake);
    await vi.advanceTimersByTimeAsync(0);
    wake.wake(); await vi.advanceTimersByTimeAsync(0);
    expect(status.controlHealthy).toBe(false);
    await vi.advanceTimersByTimeAsync(4999);
    expect(control.claim).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(control.claim).toHaveBeenCalledTimes(3);
    shutdown.abort(); await running;
  });
  it("does not lose a wake arriving during a claim or a running job", async () => {
    vi.useFakeTimers();
    const control = client(); const shutdown = new AbortController(); const wake = createWakeSignal();
    let releaseClaim!: (value: AgentJob | null) => void;
    let releaseJob!: (value: typeof result) => void;
    control.claim = vi.fn().mockImplementationOnce(() => new Promise<AgentJob | null>((resolve) => { releaseClaim = resolve; }))
      .mockResolvedValueOnce(job()).mockResolvedValue(null);
    const runtime = vi.fn(() => new Promise<typeof result>((resolve) => { releaseJob = resolve; }));
    const running = runSupervisor(config, control, shutdown.signal, state(), runtime, async () => true, wake);
    await vi.advanceTimersByTimeAsync(0);
    wake.wake(); wake.wake(); releaseClaim(null);
    await vi.advanceTimersByTimeAsync(0);
    expect(control.claim).toHaveBeenCalledTimes(2);
    expect(runtime).toHaveBeenCalledOnce();
    wake.wake(); wake.wake(); releaseJob(result);
    await vi.advanceTimersByTimeAsync(0);
    expect(control.complete).toHaveBeenCalledOnce();
    expect(control.claim).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(100);
    expect(control.claim).toHaveBeenCalledTimes(3);
    shutdown.abort(); await running;
    expect(vi.getTimerCount()).toBe(0);
  });
  it("keeps the ownership renewal and five-second poll after a completed job", async () => {
    vi.useFakeTimers();
    const control = client(); const shutdown = new AbortController();
    let releaseJob!: (value: typeof result) => void;
    control.claim = vi.fn().mockResolvedValueOnce(job()).mockResolvedValue(null);
    const running = runSupervisor(config, control, shutdown.signal, state(), () => new Promise<typeof result>((resolve) => { releaseJob = resolve; }), async () => true);
    await vi.advanceTimersByTimeAsync(9999);
    expect(control.heartbeat).not.toHaveBeenCalled();
    releaseJob(result);
    await vi.advanceTimersByTimeAsync(0);
    expect(control.heartbeat).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(4999);
    expect(control.claim).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(control.claim).toHaveBeenCalledTimes(2);
    shutdown.abort(); await running;
  });
});
