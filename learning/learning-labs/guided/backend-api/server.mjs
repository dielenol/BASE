import http from "node:http";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";

export function createServer({ now = () => Date.now(), limit = 30 } = {}) {
  const records = new Map([
    [
      "task-1",
      {
        id: "task-1",
        ownerId: "alice",
        title: "read API contract",
        status: "open",
        completedEffects: 0,
      },
    ],
  ]);
  const requests = new Map();
  const jobs = new Map();
  const keys = new Map();
  const audit = [];
  let idle = Promise.resolve();
  const server = http.createServer(async (request, response) => {
    const started = performance.now();
    const requestId = randomUUID();
    const url = new URL(request.url, "http://localhost");
    function send(status, data, code) {
      response.setHeader("x-request-id", requestId);
      audit.push({
        requestId,
        method: request.method,
        path: url.pathname,
        status,
        latencyMs: performance.now() - started,
      });
      response
        .writeHead(status, { "content-type": "application/json" })
        .end(
          JSON.stringify(
            code
              ? { error: { code, message: data, requestId } }
              : { data, requestId },
          ),
        );
    }
    const tokens = new Map([
      ["Bearer alice-token", "alice"],
      ["Bearer bob-token", "bob"],
    ]);
    const actor = tokens.get(request.headers.authorization);
    if (!actor)
      return send(401, "로컬 fixture token이 필요합니다.", "unauthenticated");
    const recent = (requests.get(actor) ?? []).filter(
      (time) => now() - time < 60_000,
    );
    if (recent.length >= limit) {
      response.setHeader("retry-after", "60");
      return send(429, "잠시 후 다시 요청하세요.", "rate_limited");
    }
    requests.set(actor, [...recent, now()]);
    const match = url.pathname.match(/^\/tasks\/([^/]+)(\/complete)?$/);
    if (match) {
      const task = records.get(match[1]);
      if (!task) return send(404, "작업이 없습니다.", "not_found");
      if (task.ownerId !== actor)
        return send(403, "다른 소유자의 작업입니다.", "forbidden");
      if (request.method === "GET" && !match[2]) return send(200, task);
      if (request.method === "POST" && match[2]) {
        const chunks = [];
        let bytes = 0;
        try {
          for await (const chunk of request) {
            bytes += chunk.length;
            if (bytes > 4096)
              return send(
                413,
                "본문은 4096바이트 이하여야 합니다.",
                "body_too_large",
              );
            chunks.push(chunk);
          }
        } catch {
          response.destroy();
          return;
        }
        const raw = Buffer.concat(chunks).toString("utf8");
        let body;
        try {
          body = JSON.parse(raw);
        } catch {
          return send(400, "JSON 문법을 확인하세요.", "invalid_json");
        }
        if (
          !body ||
          typeof body !== "object" ||
          Array.isArray(body) ||
          typeof body.note !== "string" ||
          body.note.trim().length < 5 ||
          body.note.length > 200 ||
          Object.keys(body).some((key) => key !== "note")
        )
          return send(
            422,
            "note는 5~200자 문자열이어야 합니다.",
            "invalid_input",
          );
        const key = request.headers["idempotency-key"];
        if (typeof key !== "string" || !/^[a-zA-Z0-9-]{8,80}$/.test(key))
          return send(
            422,
            "8~80자의 요청 식별 키가 필요합니다.",
            "invalid_key",
          );
        const ownerKey = actor + ":" + key;
        const previous = keys.get(ownerKey);
        if (previous) {
          if (previous.taskId !== task.id || previous.note !== body.note)
            return send(
              409,
              "같은 키에 다른 입력을 사용할 수 없습니다.",
              "key_conflict",
            );
          return send(202, { jobId: previous.jobId, duplicate: true });
        }
        const job = {
          id: randomUUID(),
          ownerId: actor,
          taskId: task.id,
          status: "queued",
          attempts: 0,
        };
        jobs.set(job.id, job);
        keys.set(ownerKey, { taskId: task.id, note: body.note, jobId: job.id });
        idle = idle
          .then(() => new Promise((resolve) => setImmediate(resolve)))
          .then(() => {
            job.attempts++;
            job.status = "running";
            if (task.status !== "completed") {
              task.status = "completed";
              task.completedEffects++;
            }
            job.status = "succeeded";
            audit.push({
              event: "job_succeeded",
              jobId: job.id,
              taskId: task.id,
              effects: task.completedEffects,
            });
          });
        return send(202, { jobId: job.id, duplicate: false });
      }
      return send(405, "지원하지 않는 method입니다.", "method_not_allowed");
    }
    const jobMatch = url.pathname.match(/^\/jobs\/([^/]+)$/);
    if (request.method === "GET" && jobMatch) {
      const job = jobs.get(jobMatch[1]);
      if (!job) return send(404, "작업 실행 기록이 없습니다.", "not_found");
      if (job.ownerId !== actor)
        return send(403, "다른 소유자의 실행입니다.", "forbidden");
      return send(200, job);
    }
    return send(404, "경로가 없습니다.", "not_found");
  });
  server.requestTimeout = 5000;
  server.lab = { audit, records, jobs, waitForIdle: () => idle };
  return server;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  createServer().listen(4011, "127.0.0.1", () =>
    console.log(
      "Local fixture API: http://127.0.0.1:4011; demo tokens are not production auth",
    ),
  );
