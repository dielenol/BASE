import { pathToFileURL } from "node:url";
export async function runLoad({
  target,
  total = 40,
  concurrency = 8,
  fail = "none",
} = {}) {
  const parsed = new URL(target);
  if (
    parsed.protocol !== "http:" ||
    !["127.0.0.1", "localhost"].includes(parsed.hostname) ||
    parsed.username ||
    parsed.password
  )
    throw new Error("local HTTP lab target만 허용합니다.");
  if (
    !Number.isInteger(total) ||
    total < 1 ||
    total > 1000 ||
    !Number.isInteger(concurrency) ||
    concurrency < 1 ||
    concurrency > 32
  )
    throw new Error("REQUESTS 1..1000, CONCURRENCY 1..32 정수가 필요합니다.");
  if (!["none", "dependency", "slow"].includes(fail))
    throw new Error("FAIL_MODE는 none/dependency/slow입니다.");
  let cursor = 0;
  const samples = [];
  const started = performance.now();
  async function worker() {
    while (cursor++ < total) {
      const begin = performance.now();
      try {
        const response = await fetch(target, {
          headers: { "x-fail-mode": fail },
          signal: AbortSignal.timeout(2000),
        });
        const body = await response.json();
        samples.push({
          status: response.status,
          source: body.source ?? "error",
          ms: performance.now() - begin,
        });
      } catch {
        samples.push({
          status: "network-error",
          source: "error",
          ms: performance.now() - begin,
        });
      }
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(total, concurrency) }, worker),
  );
  const elapsedMs = performance.now() - started;
  samples.sort((a, b) => a.ms - b.ms);
  const counts = (key) =>
    samples.reduce(
      (out, row) => ((out[row[key]] = (out[row[key]] ?? 0) + 1), out),
      {},
    );
  const percentile = (n) => samples[Math.ceil(samples.length * n) - 1].ms;
  return {
    total,
    concurrency,
    elapsedMs,
    achievedQps: total / (elapsedMs / 1000),
    statusCounts: counts("status"),
    sources: counts("source"),
    p50ms: percentile(0.5),
    p95ms: percentile(0.95),
  };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    console.log(
      JSON.stringify(
        await runLoad({
          target: process.env.TARGET,
          total: Number(process.env.REQUESTS ?? 40),
          concurrency: Number(process.env.CONCURRENCY ?? 8),
          fail: process.env.FAIL_MODE ?? "none",
        }),
        null,
        2,
      ),
    );
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
