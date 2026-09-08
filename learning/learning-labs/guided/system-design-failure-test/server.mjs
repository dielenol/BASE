import http from "node:http";
import { pathToFileURL } from "node:url";
export async function createLab({
  resilient = true,
  now = () => Date.now(),
  timeoutMs = 60,
  staleMs = 60_000,
} = {}) {
  const metrics = { upstreamCalls: 0, retries: 0, fallbacks: 0 };
  let cache;
  const dependency = http.createServer((req, res) => {
    metrics.upstreamCalls++;
    if (req.headers["x-fail-mode"] === "dependency")
      return res.writeHead(503).end("unavailable");
    const timer = setTimeout(
      () =>
        res
          .writeHead(200, { "content-type": "application/json" })
          .end(JSON.stringify({ items: [{ id: 1, price: 1000 }] })),
      req.headers["x-fail-mode"] === "slow" ? 250 : 10,
    );
    res.on("close", () => clearTimeout(timer));
  });
  await new Promise((resolve) => dependency.listen(0, "127.0.0.1", resolve));
  const upstream = `http://127.0.0.1:${dependency.address().port}`;
  const server = http.createServer(async (req, res) => {
    const send = (status, body) =>
      res
        .writeHead(status, {
          "content-type": "application/json",
          ...(status === 503 ? { "retry-after": "1" } : {}),
        })
        .end(JSON.stringify(body));
    if (req.method !== "GET" || req.url !== "/catalog")
      return send(404, { error: "not_found" });
    for (let attempt = 0; attempt < (resilient ? 2 : 1); attempt++) {
      if (attempt > 0) metrics.retries++;
      try {
        const reply = await fetch(upstream, {
          headers: { "x-fail-mode": req.headers["x-fail-mode"] ?? "none" },
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!reply.ok) {
          await reply.body?.cancel();
          throw new Error("dependency failed");
        }
        const value = await reply.json();
        cache = { value, at: now() };
        return send(200, { ...value, source: "live", ageMs: 0 });
      } catch {
        /* GET only: at most one retry; never report an unconfirmed write as success. */
      }
    }
    if (resilient && cache && now() - cache.at <= staleMs) {
      metrics.fallbacks++;
      return send(200, {
        ...cache.value,
        source: "stale-cache",
        ageMs: now() - cache.at,
      });
    }
    return send(503, { error: "dependency_unavailable" });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const close = async () => {
    await Promise.all(
      [server, dependency].map(
        (s) =>
          new Promise((resolve) => {
            s.closeAllConnections();
            s.close(resolve);
          }),
      ),
    );
  };
  return {
    server,
    dependency,
    metrics,
    base: `http://127.0.0.1:${server.address().port}`,
    close,
  };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const lab = await createLab({ resilient: process.env.RESILIENT !== "0" });
  console.log(
    JSON.stringify({
      TARGET: lab.base + "/catalog",
      resilient: process.env.RESILIENT !== "0",
    }),
  );
  for (const signal of ["SIGINT", "SIGTERM"])
    process.on(signal, () => void lab.close().then(() => process.exit(0)));
}
