import test from "node:test";
import assert from "node:assert/strict";
import {
  createRepository,
  startServer,
  validateSubmission,
} from "./service.mjs";

test("unit: 9자는 거부하고 10자는 허용한다", () => {
  assert.equal(validateSubmission("123456789"), false);
  assert.equal(validateSubmission("1234567890"), true);
});
test("repository: 저장 실패는 증거를 추가하지 않고 다음 요청으로 복구한다", () => {
  const store = createRepository();
  assert.equal(store.save("독립된 테스트용 제출입니다", true).status, 503);
  assert.equal(store.submissions.length, 0);
  assert.equal(store.save("독립된 테스트용 제출입니다").status, 201);
  assert.equal(store.submissions.length, 1);
});
test("HTTP integration: 진도 실패와 관계없이 수업은 보이고 다음 요청은 복구한다", async (t) => {
  const app = await startServer();
  t.after(app.close);
  assert.equal(
    (await fetch(app.url + "/api/progress?mode=failure")).status,
    503,
  );
  assert.equal((await fetch(app.url + "/api/lesson")).status, 200);
  assert.deepEqual(await (await fetch(app.url + "/api/progress")).json(), {
    count: 0,
  });
  assert.equal((await fetch(app.url + "/unknown")).status, 404);
  assert.deepEqual(app.requests, { lesson: 1, progress: 2 });
  for (const raw of ["null", "[]", "not-json"]) {
    const bad = await fetch(app.url + "/api/submissions", {
      method: "POST",
      body: raw,
    });
    assert.equal(bad.status, 400);
  }
  const oversized = await fetch(app.url + "/api/submissions", {
    method: "POST",
    body: JSON.stringify({ text: "x".repeat(9000) }),
  });
  assert.equal(oversized.status, 413);
  assert.equal(app.repository.submissions.length, 0);
});

test("read retry: 5xx만 100/200ms 간격으로 최대 3회; 4xx는 즉시 반환", async () => {
  const { retryRead } = await import("./service.mjs");
  let calls = 0;
  const waits = [];
  const result = await retryRead(
    async () => new Response(null, { status: ++calls < 3 ? 503 : 200 }),
    async (ms) => {
      waits.push(ms);
    },
  );
  assert.equal(result.status, 200);
  assert.equal(calls, 3);
  assert.deepEqual(waits, [100, 200]);
  let deniedCalls = 0;
  assert.equal(
    (
      await retryRead(async () => {
        deniedCalls++;
        return new Response(null, { status: 403 });
      })
    ).status,
    403,
  );
  assert.equal(deniedCalls, 1);
});
