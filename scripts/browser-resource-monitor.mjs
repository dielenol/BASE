import { execFileSync } from "node:child_process";
import { readFileSync, statfsSync } from "node:fs";
import { freemem, totalmem } from "node:os";

function optionalRead(path) {
  try {
    return readFileSync(path, "utf8").trim();
  } catch {
    return null;
  }
}

let sampleCount = 0;

function sample() {
  const result = {
    timestamp: new Date().toISOString(),
    totalMemoryBytes: totalmem(),
    freeMemoryBytes: freemem(),
    memoryInfo: optionalRead("/proc/meminfo"),
    memoryPressure: optionalRead("/proc/pressure/memory"),
    memoryEvents: optionalRead("/sys/fs/cgroup/memory.events"),
    cpuPressure: optionalRead("/proc/pressure/cpu"),
    ioPressure: optionalRead("/proc/pressure/io"),
  };
  try {
    // comm contains executable names only, never arguments or environment secrets.
    const rows = execFileSync("ps", ["-eo", "pid,ppid,rss,pcpu,comm"], {
      encoding: "utf8",
      timeout: 1_000,
      maxBuffer: 1024 * 1024,
      stdio: ["ignore", "pipe", "ignore"],
    }).trim().split("\n").slice(1);
    result.processes = rows.flatMap((row) => {
      const match = row.trim().match(/^(\d+)\s+(\d+)\s+(\d+)\s+([\d.]+)\s+(.+)$/);
      return match ? [{
        pid: Number(match[1]),
        parentPid: Number(match[2]),
        rssKiB: Number(match[3]),
        cpuPercent: Number(match[4]),
        executable: match[5],
      }] : [];
    }).sort((a, b) => b.rssKiB - a.rssKiB).slice(0, 15);
  } catch {
    result.processes = null;
  }
  try {
    const stats = statfsSync("/dev/shm");
    result.sharedMemory = {
      totalBytes: stats.blocks * stats.bsize,
      availableBytes: stats.bavail * stats.bsize,
    };
  } catch {
    result.sharedMemory = null;
  }
  console.log(JSON.stringify(result));
  // stderr stays in the live CI log while stdout is retained as the full artifact.
  if (sampleCount++ % 4 === 0) {
    console.error(JSON.stringify({
      source: "browser-resources",
      timestamp: result.timestamp,
      freeMemoryBytes: result.freeMemoryBytes,
      memoryPressure: result.memoryPressure,
      memoryEvents: result.memoryEvents,
      sharedMemory: result.sharedMemory,
      topProcesses: result.processes?.slice(0, 3) ?? null,
    }));
  }
}

sample();
setInterval(sample, 15_000);
