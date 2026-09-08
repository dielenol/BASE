import { fork } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
export async function compare() {
  const child = fork(new URL("./runtime-observer.mjs", import.meta.url), {
    env: { ...process.env, PORT: "0" },
    stdio: ["ignore", "ignore", "inherit", "ipc"],
  });
  const message = (event) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        child.off("message", listener);
        reject(new Error("child " + event + " timeout"));
      }, 5000);
      function listener(value) {
        if (value.event === event) {
          clearTimeout(timer);
          child.off("message", listener);
          resolve(value);
        }
      }
      child.on("message", listener);
    });
  try {
    const ready = await message("ready");
    const base = `http://127.0.0.1:${ready.port}`;
    const rows = [];
    for (const mode of ["blocking", "worker"]) {
      // Client is a DIFFERENT process, so its health-request clock continues while the server blocks.
      const started = message("compute-started");
      const computation = fetch(base + "/" + mode, {
        signal: AbortSignal.timeout(10000),
      }).then((r) => r.json());
      await started;
      const begin = performance.now();
      const health = await fetch(base + "/health", {
        signal: AbortSignal.timeout(10000),
      });
      await health.json();
      const healthMs = performance.now() - begin;
      rows.push({ mode, healthMs, ...(await computation) });
    }
    assert.equal(rows[0].checksum, rows[1].checksum);
    assert.equal(rows[0].pid, rows[1].pid);
    assert.equal(rows[0].threadId, 0);
    assert.ok(rows[1].threadId > 0);
    // Timing is reported, not a flaky machine-speed assertion. Same-result + separate thread is asserted.
    const metrics = await (await fetch(base + "/metrics")).json();
    return {
      rows,
      metrics,
      healthImproved: rows[1].healthMs < rows[0].healthMs,
      passed: true,
    };
  } finally {
    const exited = once(child, "exit");
    child.kill("SIGTERM");
    await exited;
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(await compare(), null, 2));
