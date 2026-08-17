import type { QueueMetrics } from "./database.js";
import type { WorkerLogger } from "./logger.js";

const HEARTBEAT_INTERVAL_MS = 60_000;
const ALERT_COOLDOWN_MS = 15 * 60_000;
const OVERDUE_ALERT_MS = 5 * 60_000;

export class OperationalMonitor {
  #heartbeatTimer: NodeJS.Timeout | null = null;
  readonly #lastAlerts = new Map<string, number>();
  #lastDeadCount: number | null = null;

  constructor(
    private readonly healthchecksPingUrl: string | null,
    private readonly discordWebhookUrl: string | null,
    private readonly isReady: () => boolean,
    private readonly logger: WorkerLogger,
  ) {}

  start(): void {
    if (!this.healthchecksPingUrl || this.#heartbeatTimer) return;
    this.#heartbeatTimer = setInterval(() => {
      if (this.isReady()) void this.#pingHealthchecks();
    }, HEARTBEAT_INTERVAL_MS);
    this.#heartbeatTimer.unref();
    if (this.isReady()) void this.#pingHealthchecks();
  }

  stop(): void {
    if (this.#heartbeatTimer) clearInterval(this.#heartbeatTimer);
    this.#heartbeatTimer = null;
  }

  async observeQueue(metrics: QueueMetrics, now: Date): Promise<void> {
    if (metrics.owner !== "worker") return;
    if (
      metrics.oldestOverdueAt
      && now.getTime() - metrics.oldestOverdueAt.getTime() >= OVERDUE_ALERT_MS
    ) {
      await this.#alert(
        "overdue",
        `notification backlog is overdue by ${Math.floor(
          (now.getTime() - metrics.oldestOverdueAt.getTime()) / 60_000,
        )} minutes (count=${metrics.overdue})`,
        now,
      );
    }
    const previousDeadCount = this.#lastDeadCount;
    this.#lastDeadCount = metrics.dead;
    if (
      metrics.dead > 0
      && (previousDeadCount === null || metrics.dead > previousDeadCount)
    ) {
      await this.#alert("dead", `dead notification jobs detected (count=${metrics.dead})`, now);
    }
  }

  async reportRuntimeError(code: string, now = new Date()): Promise<void> {
    await this.#alert("runtime", `worker runtime degraded (code=${code.slice(0, 100)})`, now);
  }

  async #pingHealthchecks(): Promise<void> {
    if (!this.healthchecksPingUrl) return;
    try {
      const response = await fetch(this.healthchecksPingUrl, {
        method: "POST",
        body: "",
        signal: AbortSignal.timeout(5_000),
      });
      if (!response.ok) {
        this.logger.warn("healthchecks_ping_rejected", { status: response.status });
      }
    } catch (error) {
      this.logger.error("healthchecks_ping_failed", error);
    }
  }

  async #alert(key: string, message: string, now: Date): Promise<void> {
    if (!this.discordWebhookUrl) return;
    const lastAt = this.#lastAlerts.get(key) ?? 0;
    if (now.getTime() - lastAt < ALERT_COOLDOWN_MS) return;
    this.#lastAlerts.set(key, now.getTime());
    try {
      const response = await fetch(this.discordWebhookUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          content: `[life-os-worker] ${message}`,
          allowed_mentions: { parse: [] },
        }),
        signal: AbortSignal.timeout(5_000),
      });
      if (!response.ok) {
        this.logger.warn("discord_alert_rejected", { key, status: response.status });
      }
    } catch (error) {
      this.logger.error("discord_alert_failed", error, { key });
    }
  }
}
