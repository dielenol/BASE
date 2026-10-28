import type { WorkerMode } from "./config.js";

export type ProcessState = "STARTING" | "RUNNING" | "STOPPING" | "STOPPED";
export type ReadinessComponent = "database" | "push" | "scheduler";
export const SCAN_GRACE_MS = 120_000;

export class WorkerHealthState {
  readonly #startedAt = Date.now();
  readonly #components: Record<ReadinessComponent, boolean> = {
    database: false,
    push: false,
    scheduler: false,
  };
  #state: ProcessState = "STARTING";
  #lastScanAt: Date | null = null;
  #nextScanAt: Date | null = null;
  #budgetPause: { reason: string; retryAt: string } | null = null;

  constructor(
    readonly mode: WorkerMode,
    readonly sourceRevision: string,
    private readonly scanFreshnessMs: number,
  ) {}

  setProcessState(state: ProcessState): void {
    this.#state = state;
  }

  setComponent(component: ReadinessComponent, ready: boolean): void {
    this.#components[component] = ready;
  }

  recordScan(at: Date): void {
    this.#lastScanAt = at;
    this.#nextScanAt = null;
    this.#components.database = true;
    this.#components.scheduler = true;
  }

  scheduleScan(at: Date): void {
    this.#nextScanAt = at;
  }

  pauseForBudget(reason: string, retryAt: Date): void {
    this.#budgetPause = { reason, retryAt: retryAt.toISOString() };
    this.#components.database = false;
    this.#components.scheduler = false;
  }

  clearBudgetPause(): void {
    this.#budgetPause = null;
  }

  health(): Record<string, unknown> {
    return {
      service: "life-os-worker",
      state: this.#state,
      uptimeSeconds: Math.max(0, Math.floor((Date.now() - this.#startedAt) / 1_000)),
      budget: this.#budgetPause ? { paused: true, ...this.#budgetPause } : { paused: false },
    };
  }

  readiness(now = new Date()): Record<string, unknown> & { ready: boolean } {
    const components = { ...this.#components };
    const scanFresh = this.#lastScanAt !== null
      && now.getTime() <= (this.#nextScanAt
        ? this.#nextScanAt.getTime() + SCAN_GRACE_MS
        : this.#lastScanAt.getTime() + this.scanFreshnessMs);
    const ready = this.#state === "RUNNING"
      && this.#budgetPause === null
      && scanFresh
      && Object.values(components).every(Boolean);
    return {
      ...this.health(),
      sourceRevision: this.sourceRevision,
      mode: this.mode,
      ready,
      components,
      lastScanAt: this.#lastScanAt?.toISOString() ?? null,
      nextScanAt: this.#nextScanAt?.toISOString() ?? null,
    };
  }
}
