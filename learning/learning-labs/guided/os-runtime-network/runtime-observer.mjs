import http from "node:http";
import { monitorEventLoopDelay } from "node:perf_hooks";
import { Worker, threadId } from "node:worker_threads";
import { calculate } from "./workload.mjs";
const histogram = monitorEventLoopDelay({ resolution: 10 });
histogram.enable();
let active = false;
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://local");
  const reply = (status, value) =>
    res
      .writeHead(status, { "content-type": "application/json" })
      .end(JSON.stringify(value));
  if (url.pathname === "/health")
    return reply(200, { pid: process.pid, threadId, active });
  if (url.pathname === "/metrics")
    return reply(200, {
      pid: process.pid,
      threadId,
      ...process.memoryUsage(),
      cpuMicros: process.cpuUsage(),
      eventLoopP99ms: histogram.percentile(99) / 1e6,
    });
  if (!["/blocking", "/worker"].includes(url.pathname))
    return reply(404, { error: "not_found" });
  const iterations = Number(url.searchParams.get("iterations") ?? 60_000_000);
  if (
    !Number.isInteger(iterations) ||
    iterations < 1 ||
    iterations > 200_000_000
  )
    return reply(422, { error: "iterations must be integer 1..200000000" });
  if (active) return reply(429, { error: "one CPU job at a time" });
  active = true;
  const start = performance.now();
  const cpu = process.cpuUsage();
  process.send?.({ event: "compute-started", mode: url.pathname });
  try {
    let result;
    if (url.pathname === "/blocking")
      result = { checksum: calculate(iterations), threadId, pid: process.pid };
    else
      result = await new Promise((resolve, reject) => {
        const worker = new Worker(
          new URL("./cpu-worker.mjs", import.meta.url),
          { workerData: { iterations } },
        );
        worker.once("message", resolve);
        worker.once("error", reject);
        worker.once("exit", (code) => {
          if (code !== 0) reject(new Error("worker exited " + code));
        });
      });
    reply(200, {
      ...result,
      iterations,
      elapsedMs: performance.now() - start,
      cpuMicros: process.cpuUsage(cpu),
    });
  } catch {
    return reply(500, { error: "computation_failed" });
  } finally {
    active = false;
  }
});
server.listen(Number(process.env.PORT ?? 4031), "127.0.0.1", () => {
  const info = {
    event: "ready",
    pid: process.pid,
    port: server.address().port,
  };
  process.send?.(info);
  console.log(JSON.stringify(info));
});
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    histogram.disable();
    server.closeAllConnections();
    server.close(() => process.exit(0));
  });
