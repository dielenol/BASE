import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";

import { expect, test } from "vitest";

test("browser diagnostics emit bounded resource data and stop with their CI step", { timeout: 10_000 }, async () => {
  const monitor = spawn(process.execPath, [
    fileURLToPath(new URL("../../scripts/browser-resource-monitor.mjs", import.meta.url)),
  ], { stdio: ["ignore", "pipe", "pipe"] });
  const closed = once(monitor, "close");
  try {
    const line = await new Promise<string>((resolve, reject) => {
      let output = "";
      const deadline = setTimeout(() => reject(new Error("No resource sample emitted")), 5_000);
      monitor.stdout.on("data", (chunk) => {
        output += String(chunk);
        if (output.includes("\n")) {
          clearTimeout(deadline);
          resolve(output.split("\n")[0]);
        }
      });
      monitor.on("error", (error) => {
        clearTimeout(deadline);
        reject(error);
      });
    });
    const sample = JSON.parse(line);
    expect(Number.isNaN(Date.parse(sample.timestamp))).toBe(false);
    expect(sample.totalMemoryBytes).toBeGreaterThan(0);
    expect(sample.freeMemoryBytes).toBeGreaterThanOrEqual(0);
    expect(sample.processes.length).toBeGreaterThan(0);
    expect(sample.processes.length).toBeLessThanOrEqual(15);
    expect(sample.processes[0]).toEqual({
      pid: expect.any(Number),
      parentPid: expect.any(Number),
      rssKiB: expect.any(Number),
      cpuPercent: expect.any(Number),
      executable: expect.any(String),
    });
  } finally {
    monitor.kill("SIGTERM");
    expect(await closed).toEqual([null, "SIGTERM"]);
  }
});
