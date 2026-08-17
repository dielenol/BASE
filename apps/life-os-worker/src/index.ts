import "dotenv/config";

import { loadWorkerConfig } from "./config.js";
import { logger } from "./logger.js";
import { WorkerRuntime } from "./runtime.js";

const SHUTDOWN_TIMEOUT_MS = 15_000;

async function main(): Promise<void> {
  const runtime = new WorkerRuntime(loadWorkerConfig());
  let shuttingDown = false;

  const shutdown = (signal: NodeJS.Signals) => {
    if (shuttingDown) return;
    shuttingDown = true;
    const timeout = setTimeout(() => {
      logger.error("worker_shutdown_timeout", new Error("Graceful shutdown timed out."), {
        timeoutMs: SHUTDOWN_TIMEOUT_MS,
      });
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    timeout.unref();

    void runtime.stop(signal).then(() => {
      clearTimeout(timeout);
    }).catch((error) => {
      clearTimeout(timeout);
      logger.error("worker_shutdown_failed", error);
      process.exitCode = 1;
    });
  };

  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
  await runtime.start();
}

main().catch((error) => {
  logger.error("worker_fatal", error);
  process.exitCode = 1;
});
