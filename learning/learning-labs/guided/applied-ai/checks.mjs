import assert from "node:assert/strict";
import test from "node:test";
import { startAppliedAiServer, verifyCitations } from "./server.mjs";
import { groundedAnswer } from "../../week-15/boundaries.mjs";

async function fixture(t, options) {
  const app = await startAppliedAiServer(0, options);
  t.after(() => app.close());
  return app;
}
async function session(app, user = "alice") {
  const response = await fetch(app.url + "/api/session", {
    method: "POST",
    headers: { "content-type": "application/json", origin: app.url },
    body: JSON.stringify({ user }),
  });
  assert.equal(response.status, 201);
  return response.headers.get("set-cookie").split(";")[0];
}
async function api(app, cookie, path, method = "GET", body, origin = app.url) {
  const response = await fetch(app.url + path, {
    method,
    headers: {
      cookie,
      ...(body ? { "content-type": "application/json", origin } : {}),
    },
    body: body && JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}
async function propose(app, cookie, question = "스코프") {
  const result = await api(app, cookie, "/api/proposals", "POST", { question });
  assert.equal(result.status, 201);
  return result.body.proposal;
}

test("HTTP: 근거·제안·승인·실행 뒤 계획 조회가 같은 version을 보인다", async (t) => {
  const app = await fixture(t);
  const cookie = await session(app);
  const proposal = await propose(app, cookie);
  assert.equal(proposal.suggestion.citations[0].id, "scope-v2");
  assert.deepEqual(proposal.change, {
    action: "request_review",
    target: "task-1",
    value: "review",
    version: 0,
  });
  const approval = await api(
    app,
    cookie,
    `/api/proposals/${proposal.id}/approve`,
    "POST",
    {},
  );
  assert.equal(approval.status, 201);
  const executed = await api(
    app,
    cookie,
    `/api/approvals/${approval.body.approval.id}/execute`,
    "POST",
    {},
  );
  assert.equal(executed.status, 200);
  assert.deepEqual(executed.body.plan, {
    id: "task-1",
    status: "review",
    version: 1,
  });
  assert.deepEqual((await api(app, cookie, "/api/plan")).body, {
    plan: executed.body.plan,
    writes: 1,
  });
});

test("HTTP: local session·same-origin 없이 쓰지 못하고 생성 장애는 503 fallback이다", async (t) => {
  const app = await fixture(t);
  const unauthenticated = await fetch(app.url + "/api/proposals", {
    method: "POST",
    headers: { "content-type": "application/json", origin: app.url },
    body: JSON.stringify({ question: "스코프" }),
  });
  assert.equal(unauthenticated.status, 401);
  const cookie = await session(app);
  assert.equal(
    (
      await api(app, "lab_session=changed", "/api/proposals", "POST", {
        question: "스코프",
      })
    ).status,
    401,
  );
  assert.equal(
    (
      await api(
        app,
        cookie,
        "/api/proposals",
        "POST",
        { question: "스코프" },
        "http://attacker.invalid",
      )
    ).status,
    403,
  );
  assert.equal((await api(app, cookie, "/api/plan")).body.writes, 0);
  const unavailable = await fixture(t, {
    draft: async () => {
      throw new Error("GENERATION_UNAVAILABLE");
    },
  });
  const unavailableCookie = await session(unavailable);
  assert.deepEqual(
    await api(unavailable, unavailableCookie, "/api/proposals", "POST", {
      question: "스코프",
    }),
    { status: 503, body: { error: "GENERATION_UNAVAILABLE" } },
  );
  assert.equal(
    (await api(unavailable, unavailableCookie, "/api/plan")).body.writes,
    0,
  );
});

test("HTTP: 승인 대상·version 변조, 재사용, 만료는 쓰기 없이 거절한다", async (t) => {
  let clock = 0;
  const app = await fixture(t, { now: () => clock });
  const cookie = await session(app);
  const first = await propose(app, cookie);
  const second = await propose(app, cookie);
  const firstApproval = await api(
    app,
    cookie,
    `/api/proposals/${first.id}/approve`,
    "POST",
    {},
  );
  const secondApproval = await api(
    app,
    cookie,
    `/api/proposals/${second.id}/approve`,
    "POST",
    {},
  );
  assert.equal(
    (
      await api(app, cookie, `/api/proposals/${first.id}/approve`, "POST", {
        target: "task-2",
      })
    ).status,
    422,
  );
  assert.equal(
    (
      await api(
        app,
        cookie,
        `/api/approvals/${firstApproval.body.approval.id}/execute`,
        "POST",
        {},
      )
    ).status,
    200,
  );
  assert.equal(
    (
      await api(
        app,
        cookie,
        `/api/approvals/${firstApproval.body.approval.id}/execute`,
        "POST",
        {},
      )
    ).status,
    409,
  );
  assert.equal(
    (
      await api(
        app,
        cookie,
        `/api/approvals/${secondApproval.body.approval.id}/execute`,
        "POST",
        {},
      )
    ).status,
    409,
  );
  assert.equal((await api(app, cookie, "/api/plan")).body.writes, 1);
  const stale = await propose(app, cookie);
  const staleApproval = await api(
    app,
    cookie,
    `/api/proposals/${stale.id}/approve`,
    "POST",
    {},
  );
  clock = 60_000;
  assert.equal(
    (
      await api(
        app,
        cookie,
        `/api/approvals/${staleApproval.body.approval.id}/execute`,
        "POST",
        {},
      )
    ).status,
    409,
  );
  assert.equal((await api(app, cookie, "/api/plan")).body.writes, 1);
});

test("HTTP: 근거 없음과 거절은 변경 0건을 유지하고 기본 경로를 선택하게 한다", async (t) => {
  const app = await fixture(t);
  const cookie = await session(app);
  const unsupported = await api(app, cookie, "/api/proposals", "POST", {
    question: "날씨",
  });
  assert.deepEqual(unsupported, {
    status: 422,
    body: { error: "NO_GROUNDING" },
  });
  const proposal = await propose(app, cookie);
  const rejected = await api(
    app,
    cookie,
    `/api/proposals/${proposal.id}/reject`,
    "POST",
    {},
  );
  assert.equal(rejected.status, 200);
  assert.equal(rejected.body.proposal.status, "rejected");
  assert.deepEqual((await api(app, cookie, "/api/plan")).body, {
    plan: { id: "task-1", status: "submitted", version: 0 },
    writes: 0,
  });
});

test("HTTP: Bob 로그인은 가능하지만 Alice 계획 조회·제안·승인·거절·실행은 모두 403이다", async (t) => {
  const app = await fixture(t);
  const alice = await session(app);
  const bob = await session(app, "bob");
  const proposal = await propose(app, alice);
  const approved = await api(
    app,
    alice,
    `/api/proposals/${proposal.id}/approve`,
    "POST",
    {},
  );
  const before = (await api(app, alice, "/api/plan")).body;
  const proposalsBefore = app.server.lab.proposals.size;
  for (const [path, method, body] of [
    ["/api/plan", "GET", undefined],
    ["/api/proposals", "POST", { question: "스코프" }],
    [`/api/proposals/${proposal.id}/approve`, "POST", {}],
    [`/api/proposals/${proposal.id}/reject`, "POST", {}],
    [`/api/approvals/${approved.body.approval.id}/execute`, "POST", {}],
  ])
    assert.deepEqual(await api(app, bob, path, method, body), {
      status: 403,
      body: { error: "FORBIDDEN" },
    });
  assert.deepEqual((await api(app, alice, "/api/plan")).body, before);
  assert.equal(app.server.lab.proposals.size, proposalsBefore);
  assert.equal(app.server.lab.workflow.writes.length, 0);
  const executed = await api(
    app,
    alice,
    `/api/approvals/${approved.body.approval.id}/execute`,
    "POST",
    {},
  );
  assert.equal(executed.status, 200);
  assert.equal(executed.body.writes, 1);
});

test("citation: 실제 문자열의 정수 범위와 quote만 허용하고 초과·역순·빈 범위·위조를 거부한다", () => {
  const valid = groundedAnswer("스코프");
  assert.doesNotThrow(() => verifyCitations(valid));
  const citation = valid.citations[0];
  for (const change of [
    { end: 99999 },
    { start: 5, end: 2 },
    { start: 0, end: 0 },
    { start: -1 },
    { start: 0.5 },
    { end: citation.end - 0.5 },
    { quote: "원문과 다른 인용" },
    { id: "missing-document" },
    { version: citation.version + 1 },
    { updatedAt: "2000-01-01" },
  ])
    assert.throws(
      () =>
        verifyCitations({ ...valid, citations: [{ ...citation, ...change }] }),
      /UNSUPPORTED_CITATION/,
    );
});
