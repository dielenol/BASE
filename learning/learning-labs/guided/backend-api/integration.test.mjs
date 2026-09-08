import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "./server.mjs";
async function fixture(t, options) {
  const server = createServer(options);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await server.lab.waitForIdle();
    await new Promise((resolve) => {
      server.closeAllConnections();
      server.close(resolve);
    });
  });
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}
const headers = {
  authorization: "Bearer alice-token",
  "content-type": "application/json",
  "idempotency-key": "complete-0001",
};
test("HTTP 계약: 정상·401·403·404·422·null/배열/본문상한", async (t) => {
  const { base, server } = await fixture(t);
  assert.equal((await fetch(base + "/tasks/task-1")).status, 401);
  for (const authorization of ["toString", "constructor"])
    assert.equal(
      (await fetch(base + "/tasks/task-1", { headers: { authorization } }))
        .status,
      401,
    );
  assert.equal((await fetch(base + "/tasks/task-1", { headers })).status, 200);
  assert.equal(
    (
      await fetch(base + "/tasks/task-1", {
        headers: { authorization: "Bearer bob-token" },
      })
    ).status,
    403,
  );
  assert.equal((await fetch(base + "/tasks/missing", { headers })).status, 404);
  for (const raw of ["null", "[]", "{}", '{"note":3}'])
    assert.equal(
      (
        await fetch(base + "/tasks/task-1/complete", {
          method: "POST",
          headers,
          body: raw,
        })
      ).status,
      422,
    );
  assert.equal(
    (
      await fetch(base + "/tasks/task-1/complete", {
        method: "POST",
        headers,
        body: "{",
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await fetch(base + "/tasks/task-1/complete", {
        method: "POST",
        headers,
        body: "x".repeat(5000),
      })
    ).status,
    413,
  );
  assert.equal(server.lab.jobs.size, 0);
  assert.equal(
    (await fetch(base + "/tasks/task-1", { headers })).status,
    200,
    "invalid JSON must not crash server",
  );
});
test("background job이 실제 완료 효과를 만들고 중복 요청은 같은 job을 반환한다", async (t) => {
  const { base, server } = await fixture(t);
  const send = () =>
    fetch(base + "/tasks/task-1/complete", {
      method: "POST",
      headers,
      body: JSON.stringify({ note: "실제 수행 완료 증거" }),
    });
  const replies = await Promise.all([send(), send()]);
  assert.deepEqual(
    replies.map((r) => r.status),
    [202, 202],
  );
  const bodies = await Promise.all(replies.map((r) => r.json()));
  assert.equal(bodies[0].data.jobId, bodies[1].data.jobId);
  await server.lab.waitForIdle();
  const task = (await (await fetch(base + "/tasks/task-1", { headers })).json())
    .data;
  assert.equal(task.status, "completed");
  assert.equal(task.completedEffects, 1);
  assert.equal(
    (
      await (
        await fetch(base + "/jobs/" + bodies[0].data.jobId, { headers })
      ).json()
    ).data.status,
    "succeeded",
  );
  assert.equal(
    server.lab.audit.filter((row) => row.event === "job_succeeded").length,
    1,
  );
  const conflict = await fetch(base + "/tasks/task-1/complete", {
    method: "POST",
    headers,
    body: JSON.stringify({ note: "다른 완료 증거" }),
  });
  assert.equal(conflict.status, 409);
});
test("rate limit은 서버 인스턴스·사용자별로 격리되고 만료 뒤 복구한다", async (t) => {
  let clock = 0;
  const { base } = await fixture(t, { limit: 2, now: () => clock });
  for (let i = 0; i < 2; i++)
    assert.equal(
      (await fetch(base + "/tasks/task-1", { headers })).status,
      200,
    );
  const limited = await fetch(base + "/tasks/task-1", { headers });
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get("retry-after"), "60");
  clock = 60_000;
  assert.equal((await fetch(base + "/tasks/task-1", { headers })).status, 200);
  const fresh = await fixture(t, { limit: 2 });
  assert.equal(
    (await fetch(fresh.base + "/tasks/task-1", { headers })).status,
    200,
  );
});
