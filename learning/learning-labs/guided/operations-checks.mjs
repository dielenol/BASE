import { test } from "node:test";
import assert from "node:assert/strict";
import { startOperationsLab, summarize } from "./operations.mjs";

test("real HTTP failure is correlated and recovery uses a separate measurement window", async () => {
  const app = await startOperationsLab();
  try {
    for (let index = 0; index < 10; index++) {
      const response = await fetch(
        `${app.url}/work${index === 0 ? "?fail=1" : ""}`,
      );
      const record = await response.json();
      assert.equal(record.traceId, response.headers.get("x-request-id"));
      assert.equal(record.status, response.status);
      assert.ok(record.durationMs >= record.spans[0].durationMs);
    }
    assert.equal(summarize(app.requests).successRate, 0.9);
    assert.equal(summarize(app.requests).alert, true);
    const recovered = [];
    for (let index = 0; index < 10; index++)
      recovered.push(await (await fetch(`${app.url}/work`)).json());
    assert.equal(summarize(recovered).successRate, 1);
    assert.equal(summarize(recovered).alert, false);
    assert.equal(summarize([]).successRate, null);
    assert.equal(summarize(app.requests).count, 20);
  } finally {
    await app.close();
  }
});
