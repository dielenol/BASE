import { createServer } from "node:http";
import { readConfig } from "./config.js";
import { createControlClient } from "./control-client.js";
import { runSupervisor, type SupervisorState } from "./supervisor.js";

async function main() {
  const config = readConfig(process.env);
  const stop = new AbortController();
  const state: SupervisorState = { stopping: false, controlHealthy: false, active: false };
  const server = createServer((request, response) => {
    if (request.method !== "GET" || !["/healthz", "/readyz"].includes(request.url ?? "")) {
      response.writeHead(404).end(); return;
    }
    const ready = !state.stopping && (request.url === "/healthz" || state.controlHealthy);
    response.writeHead(ready ? 200 : 503, { "content-type": "application/json", "cache-control": "no-store" });
    response.end(JSON.stringify({ status: ready ? "ok" : "unavailable" }));
  });
  await new Promise<void>((resolve, reject) => { server.once("error", reject); server.listen(config.port, "0.0.0.0", resolve); });
  const shutdown = () => { state.stopping = true; stop.abort(); };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
  try { await runSupervisor(config, createControlClient(config), stop.signal, state); }
  finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

main().catch(() => { console.error("AGENT_WORKER_STARTUP_FAILED"); process.exitCode = 1; });
