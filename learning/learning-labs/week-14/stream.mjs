import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
export const hints = {
  1: [
    "먼저 입력과 출력의 관계를 생각하세요. ",
    "동일한 입력은 같은 결과를 내야 합니다.",
  ],
  2: ["범위 밖 입력을 먼저 분리하세요. ", "그 다음 정상 입력을 계산하세요."],
  3: [
    "의사코드: 입력 범위 검사 → ",
    "잘못된 입력이면 안내 → 정상 계산 → 결과 반환",
  ],
};
export async function startStreamServer(port = 0, latencyMs = 150) {
  const state = { active: 0, cancelled: 0, finished: 0, sent: 0 };
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname === "/") {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      return res.end(await readFile(new URL("./ui.html", import.meta.url)));
    }
    if (url.pathname !== "/hints") {
      res.statusCode = 404;
      return res.end();
    }
    const level = Number(url.searchParams.get("level"));
    if (![1, 2, 3].includes(level)) {
      res.statusCode = 400;
      return res.end("level must be 1, 2, or 3");
    }
    const mode = url.searchParams.get("mode");
    const abort = new AbortController();
    let complete = false;
    state.active++;
    res.on("close", () => {
      if (!complete) {
        state.cancelled++;
        abort.abort();
      }
    });
    res.writeHead(200, {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
    });
    res.flushHeaders();
    try {
      if (mode !== "empty") {
        for (const text of hints[level]) {
          await delay(latencyMs, undefined, { signal: abort.signal });
          if (mode === "error") {
            res.write(
              JSON.stringify({
                type: "error",
                message: "힌트를 불러오지 못했습니다. 기본 과제를 계속하세요.",
              }) + "\n",
            );
            break;
          }
          res.write(JSON.stringify({ type: "delta", text }) + "\n");
          state.sent++;
        }
      }
      complete = true;
      state.finished++;
      res.end(JSON.stringify({ type: "done" }) + "\n");
    } catch (error) {
      if (error.name !== "AbortError") res.destroy();
    } finally {
      state.active--;
    }
  });
  await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
  return {
    state,
    url: `http://127.0.0.1:${server.address().port}`,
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
  const app = await startStreamServer(Number(process.env.LAB_PORT ?? 3314));
  console.log(`Week14: ${app.url} — Ctrl+C로 종료`);
}
