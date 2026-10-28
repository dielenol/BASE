import { createBackgroundBudgetGuard, type BackgroundBudgetDecision } from "@life-os/notification-core";

import type { WorkerConfig } from "./config.js";
import { ConsumerRegistry, NotificationConsumer } from "./consumer.js";
import { PostgresNotificationStore, type NotificationStore } from "./database.js";
import { SCAN_GRACE_MS, WorkerHealthState } from "./health.js";
import { WorkerHttpServer } from "./http-server.js";
import { logger as defaultLogger, type WorkerLogger } from "./logger.js";
import { OperationalMonitor } from "./monitoring.js";
import { WebPushGateway, type PushGateway } from "./push.js";
import { NotificationScheduler } from "./scheduler.js";
import { WORKER_SOURCE_REVISION } from "./source-revision.js";

export interface WorkerRuntimeDependencies {
  store?: NotificationStore;
  push?: PushGateway;
  logger?: WorkerLogger;
  sourceRevision?: string;
  budgetGuard?: () => Promise<BackgroundBudgetDecision>;
}

export class WorkerRuntime {
  readonly #logger: WorkerLogger;
  readonly #store: NotificationStore;
  readonly #health: WorkerHealthState;
  readonly #monitor: OperationalMonitor;
  readonly #scheduler: NotificationScheduler;
  readonly #http: WorkerHttpServer;
  #stopPromise: Promise<void> | null = null;
  #connected = false;
  #initialized = false;

  constructor(
    private readonly config: WorkerConfig,
    dependencies: WorkerRuntimeDependencies = {},
  ) {
    this.#logger = dependencies.logger ?? defaultLogger;
    this.#store = dependencies.store ?? new PostgresNotificationStore(config, this.#logger);
    const sourceRevision = dependencies.sourceRevision ?? WORKER_SOURCE_REVISION;
    this.#health = new WorkerHealthState(
      config.mode,
      sourceRevision,
      config.recoveryIntervalMs + SCAN_GRACE_MS,
    );
    const push = dependencies.push ?? new WebPushGateway(config);
    this.#health.setComponent("push", true);

    const registry = new ConsumerRegistry();
    registry.register(new NotificationConsumer(config, this.#store, push, this.#logger));
    this.#monitor = new OperationalMonitor(
      config.healthchecksPingUrl,
      config.discordWebhookUrl,
      () => this.#health.readiness().ready,
      this.#logger,
    );
    this.#scheduler = new NotificationScheduler(
      config,
      this.#store,
      registry,
      this.#health,
      this.#monitor,
      this.#logger,
      {
        budgetGuard: dependencies.budgetGuard ?? createBackgroundBudgetGuard({
          databaseUrl: config.databaseUrl,
          ...(config.neonApiKey ? { apiKey: config.neonApiKey } : {}),
          ...(config.neonProjectId ? { projectId: config.neonProjectId } : {}),
        }),
        initialize: async () => {
          if (!this.#connected) {
            await this.#store.connect();
            this.#connected = true;
          }
          if (!this.#initialized) {
            await this.#store.initializeHeartbeat({
              instanceId: this.config.instanceId,
              mode: this.config.mode,
              sourceRevision: this.#health.sourceRevision,
              now: new Date(),
            });
            this.#initialized = true;
          }
        },
      },
    );
    this.#http = new WorkerHttpServer(config, this.#health, this.#scheduler, this.#logger);
  }

  async start(): Promise<void> {
    try {
      const port = await this.#http.listen();
      this.#logger.info("http_listening", {
        host: this.config.host,
        port,
        mode: this.config.mode,
      });
      await this.#scheduler.start();
      this.#health.setProcessState("RUNNING");
      this.#monitor.start();
      this.#logger.info("worker_started", {
        mode: this.config.mode,
        sourceRevision: this.#health.sourceRevision,
      });
    } catch (error) {
      this.#logger.error("worker_start_failed", error);
      await this.stop("startup-failure");
      throw error;
    }
  }

  stop(reason = "requested"): Promise<void> {
    if (this.#stopPromise) return this.#stopPromise;
    this.#stopPromise = this.#stop(reason);
    return this.#stopPromise;
  }

  async #stop(reason: string): Promise<void> {
    this.#health.setProcessState("STOPPING");
    this.#logger.info("worker_stopping", { reason });
    await this.#http.close().catch((error) => {
      this.#logger.error("http_close_failed", error);
    });
    await this.#scheduler.stop().catch((error) => {
      this.#logger.error("scheduler_stop_failed", error);
    });
    this.#monitor.stop();
    this.#health.setComponent("scheduler", false);
    this.#health.setComponent("database", false);
    await this.#store.close().catch((error) => {
      this.#logger.error("database_close_failed", error);
    });
    this.#health.setProcessState("STOPPED");
    this.#logger.info("worker_stopped", { reason });
  }
}
