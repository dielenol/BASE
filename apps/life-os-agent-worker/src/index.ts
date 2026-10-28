import { createServer } from "node:http";
import { ensureAppCodexHome } from "./codex-home.js";
import { readConfig } from "./config.js";
import { createControlClient } from "./control-client.js";
import { runSupervisor, type SupervisorState } from "./supervisor.js";
import { createWorkerRequestHandler } from "./http-server.js";
import { createDurableWakeSignal } from "./wake-signal.js";

async function main() {
  const config = readConfig(process.env);
  const stop = new AbortController();
  const state: SupervisorState = { stopping: false, controlHealthy: false, active: false };
  const wake = await createDurableWakeSignal(await ensureAppCodexHome(config.codexHome));
  const handler = createWorkerRequestHandler(config, state, wake);
  const server = createServer(handler.handle);
  await new Promise<void>((resolve, reject) => { server.once("error", reject); server.listen(config.port, "0.0.0.0", resolve); });
  const shutdown = () => { state.stopping = true; stop.abort(); };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
  try { await runSupervisor(config, createControlClient(config), stop.signal, state, undefined, undefined, wake); }
  finally {
    handler.close();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

main().catch(() => { console.error("AGENT_WORKER_STARTUP_FAILED"); process.exitCode = 1; });
