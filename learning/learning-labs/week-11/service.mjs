import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

export function validateSubmission(text) {
  return typeof text === "string" && text.trim().length >= 10;
}
// Each caller gets its own store: tests cannot inherit another test's submissions.
export function createRepository() {
  const submissions = [];
  return {
    submissions,
    save(text, fail = false) {
      if (!validateSubmission(text))
        return { status: 422, code: "INPUT_TOO_SHORT" };
      if (fail) return { status: 503, code: "SAVE_UNAVAILABLE" };
      submissions.push(text.trim());
      return { status: 201, count: submissions.length };
    },
  };
}
export async function startServer(port = 0) {
  const repository = createRepository();
  const requests = { lesson: 0, progress: 0 };
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname === "/") {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      return res.end(await readFile(new URL("./ui.html", import.meta.url)));
    }
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    if (url.pathname === "/api/lesson") {
      requests.lesson++;
      return res.end(
        JSON.stringify({ title: "오류가 나도 학습은 계속됩니다" }),
      );
    }
    if (url.pathname === "/api/progress") {
      requests.progress++;
      if (url.searchParams.get("mode") === "failure") {
        res.statusCode = 503;
        return res.end(JSON.stringify({ code: "PROGRESS_UNAVAILABLE" }));
      }
      return res.end(JSON.stringify({ count: repository.submissions.length }));
    }
    if (url.pathname === "/api/submissions" && req.method === "POST") {
      let raw = "";
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 8192) {
          res.statusCode = 413;
          return res.end(JSON.stringify({ code: "INPUT_TOO_LARGE" }));
        }
      }
      let body;
      try {
        body = JSON.parse(raw);
      } catch {
        res.statusCode = 400;
        return res.end("{}");
      }
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        res.statusCode = 400;
        return res.end(JSON.stringify({ code: "INVALID_INPUT" }));
      }
      const result = repository.save(body.text, body.fail === true);
      res.statusCode = result.status;
      return res.end(JSON.stringify(result));
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ code: "NOT_FOUND" }));
  });
  await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    requests,
    repository,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(resolve);
      }),
  };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const app = await startServer(Number(process.env.LAB_PORT ?? 3311));
  console.log(`Week11: ${app.url} — Ctrl+C로 종료`);
}

// Only retry reads and temporary 5xx results; a 4xx input/permission error returns immediately.
export async function retryRead(
  read,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await read();
    if (response.status < 500 || attempt === 2) return response;
    await wait(100 * 2 ** attempt);
  }
}
