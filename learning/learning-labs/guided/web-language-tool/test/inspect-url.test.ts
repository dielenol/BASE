import assert from "node:assert/strict";
import http from "node:http";
import test from "node:test";
import { inspect, parseTarget } from "../src/inspect-url.js";
test("입력은 scheme·credentials·timeout을 검증한다", async () => {
  assert.throws(() => parseTarget("file:///tmp/a"));
  assert.throws(() => parseTarget("https://u:p@example.com"));
  await assert.rejects(() => inspect("https://example.com", 0));
});
test("헤더만 측정하고 body를 취소하며 출력에서 query를 제거한다", async (t) => {
  let stopped = false;
  const server = http.createServer((_, res) => {
    res.writeHead(200, { "content-type": "text/plain" });
    res.write("first");
    const timer = setInterval(() => res.write("more"), 10);
    res.on("close", () => {
      stopped = true;
      clearInterval(timer);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(
    () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  );
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const result = await inspect(base + "/?token=do-not-log#fragment");
  assert.equal(result.status, 200);
  assert.equal(result.contentType, "text/plain");
  assert.equal(result.url, base + "/");
  for (let i = 0; i < 20 && !stopped; i++)
    await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(stopped, true);
});
test("응답이 오지 않으면 제한 시간 뒤 abort한다", async (t) => {
  const server = http.createServer(() => {});
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(
    () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  );
  await assert.rejects(
    () =>
      inspect(
        `http://127.0.0.1:${(server.address() as { port: number }).port}`,
        30,
      ),
    { name: "AbortError" },
  );
});
