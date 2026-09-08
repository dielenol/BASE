import http from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
const exec = promisify(execFile);
const file = fileURLToPath(new URL("./dist/inspect-url.js", import.meta.url));
const server = http.createServer((_, res) =>
  res
    .writeHead(200, { "content-type": "text/plain", "content-length": "2" })
    .end("ok"),
);
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
try {
  const { stdout } = await exec(process.execPath, [
    file,
    `http://127.0.0.1:${server.address().port}/?token=hidden`,
  ]);
  const result = JSON.parse(stdout);
  assert.equal(result.status, 200);
  assert.equal(result.contentLength, "2");
  assert.equal(result.url.includes("hidden"), false);
  await assert.rejects(() => exec(process.execPath, [file, "file:///tmp/a"]), {
    code: 2,
  });
  await assert.rejects(() => exec(process.execPath, [file]), { code: 2 });
  console.log(
    JSON.stringify(
      { compiledRuntime: result, invalidExit: 2, missingExit: 2, passed: true },
      null,
      2,
    ),
  );
} finally {
  await new Promise((resolve) => {
    server.closeAllConnections();
    server.close(resolve);
  });
}
