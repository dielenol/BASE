import assert from "node:assert/strict";
import test from "node:test";
import { createLab } from "./server.mjs";
import { runLoad } from "./load-test.mjs";
import { capacity } from "./capacity.mjs";
async function fixture(t, options) {
  const lab = await createLab(options);
  t.after(lab.close);
  return lab;
}
test("같은 upstream 실패: 개선 전503, 개선 후 명시한 오래된 cache200, TTL 만료503", async (t) => {
  let now = 0;
  const before = await fixture(t, { resilient: false });
  const after = await fixture(t, { now: () => now });
  const request = (lab, fail = "none") =>
    fetch(lab.base + "/catalog", { headers: { "x-fail-mode": fail } });
  assert.equal((await request(before)).status, 200);
  assert.equal((await request(before, "dependency")).status, 503);
  assert.equal(
    (await request(after, "dependency")).status,
    503,
    "cold cache cannot invent a result",
  );
  assert.equal((await request(after)).status, 200);
  now = 100;
  const stale = await (await request(after, "dependency")).json();
  assert.equal(stale.source, "stale-cache");
  assert.equal(stale.ageMs, 100);
  now = 60_001;
  assert.equal((await request(after, "dependency")).status, 503);
  assert.equal(after.metrics.fallbacks, 1);
});
test("실제 HTTP deadline·한 번 재시도·부하 숫자·실패 분류", async (t) => {
  const lab = await fixture(t);
  const result = await runLoad({
    target: lab.base + "/catalog",
    total: 4,
    concurrency: 2,
    fail: "slow",
  });
  assert.deepEqual(result.statusCounts, { 503: 4 });
  assert.equal(lab.metrics.upstreamCalls, 8);
  assert.equal(lab.metrics.retries, 4);
  assert.ok(Number.isFinite(result.p95ms));
  assert.ok(result.achievedQps > 0);
  await assert.rejects(() =>
    runLoad({ target: lab.base + "/catalog", total: 0 }),
  );
  await assert.rejects(() => runLoad({ target: "https://example.com" }));
});
test("용량 계산은 QPS와 GiB 단위를 분리한다", () => {
  const value = capacity();
  assert.ok(Math.abs(value.peakQps - 23.148148) < 0.0001);
  assert.ok(Math.abs(value.storageGiB - 8.583069) < 0.0001);
});
