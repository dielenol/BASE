import test from "node:test";
import assert from "node:assert/strict";
import { assess, measure } from "./measure.mjs";
test(
  "측정 gate: 실제 브라우저 정상 통과, 1100ms 서버 지연은 실패",
  { timeout: 30000 },
  async () => {
    const normal = await measure();
    const slow = await measure(1100);
    console.log(JSON.stringify({ normal, slow }));
    assert.equal(assess(normal), true);
    assert.equal(assess(slow), false);
    assert.ok(slow.medianMs > 800);
    assert.equal(assess({ ...normal, seriousOrCritical: 1 }), false);
    assert.equal(assess({ ...normal, keyboardWorks: false }), false);
  },
);
