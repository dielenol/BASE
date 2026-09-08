import { parentPort, workerData, threadId } from "node:worker_threads";
import { calculate } from "./workload.mjs";
parentPort.postMessage({
  checksum: calculate(workerData.iterations),
  threadId,
  pid: process.pid,
});
