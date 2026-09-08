import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { fileURLToPath } from "node:url";

export function summarize(requests) {
  const durations = requests
    .map((request) => request.durationMs)
    .sort((a, b) => a - b);
  const successRate = requests.length
    ? requests.filter((request) => request.status < 500).length /
      requests.length
    : null;
  return {
    count: requests.length,
    successRate,
    p95Ms: durations.length
      ? durations[Math.ceil(durations.length * 0.95) - 1]
      : null,
    // A small local window used to teach a gate; it is not an operational monthly SLO.
    alert: requests.length >= 10 && successRate < 0.95,
  };
}

export async function startOperationsLab() {
  const requests = [];
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname === "/metrics") {
      res.setHeader("content-type", "application/json");
      return res.end(JSON.stringify(summarize(requests)));
    }
    if (url.pathname !== "/work") {
      res.writeHead(404);
      return res.end();
    }
    const traceId = randomUUID(),
      start = performance.now(),
      spans = [];
    const readStart = performance.now();
    await new Promise((resolve) =>
      setTimeout(resolve, url.searchParams.has("slow") ? 100 : 5),
    );
    spans.push({
      name: "read-fixture",
      durationMs: performance.now() - readStart,
    });
    const status = url.searchParams.has("fail") ? 503 : 200;
    const record = {
      traceId,
      route: "/work",
      status,
      durationMs: performance.now() - start,
      spans,
    };
    requests.push(record);
    res.writeHead(status, {
      "content-type": "application/json",
      "x-request-id": traceId,
    });
    res.end(JSON.stringify(record));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    requests,
    close: async () => {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const app = await startOperationsLab();
  try {
    for (let index = 0; index < 20; index++) {
      const response = await fetch(
        `${app.url}/work${index < 5 ? "?fail=1" : ""}`,
      );
      console.log(JSON.stringify(await response.json()));
    }
    console.log("INCIDENT", JSON.stringify(summarize(app.requests)));
    const recovery = [];
    for (let index = 0; index < 10; index++)
      recovery.push(await (await fetch(`${app.url}/work`)).json());
    console.log("RECOVERY_WINDOW", JSON.stringify(summarize(recovery)));
  } finally {
    await app.close();
  }
}
