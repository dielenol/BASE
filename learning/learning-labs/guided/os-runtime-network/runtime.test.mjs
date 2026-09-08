import assert from "node:assert/strict";
import test from "node:test";
import { calculate } from "./workload.mjs";
import { compare } from "./compare.mjs";
test("동일 CPU 계산을 별도 worker에서 수행하고 process/thread와 지연을 관찰한다", async () => {
  const result = await compare();
  assert.equal(result.rows.length, 2);
  assert.ok(Number.isFinite(result.metrics.rss));
  assert.equal(calculate(3), 33);
});
