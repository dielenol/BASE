import test from "node:test";
import assert from "node:assert/strict";
import {
  allowedSource,
  createSecurityBoundary,
  fetchSource,
  safeLog,
} from "./security.mjs";

test("CSRF: 유효한 세션 쿠키만으로 cross-origin 변경은 허용하지 않는다", () => {
  const app = createSecurityBoundary();
  const alice = app.sessionFor("alice");
  const request = (origin, token = alice.csrf) =>
    new Request("http://127.0.0.1:3312/write?id=task-1", {
      method: "POST",
      headers: { cookie: `sid=${alice.id}`, origin, "x-csrf-token": token },
    });
  assert.equal(app.handle(request("https://outside.invalid")).status, 403);
  assert.equal(app.handle(request("http://127.0.0.1:3312", "bad")).status, 403);
  assert.equal(app.rows.get("task-1").value, "draft");
  assert.equal(app.handle(request("http://127.0.0.1:3312")).status, 200);
});
test("IDOR: 인증된 다른 소유자는 대상 ID를 알아도 변경하지 못한다", () => {
  const app = createSecurityBoundary();
  const bob = app.sessionFor("bob");
  const request = new Request("http://127.0.0.1:3312/write?id=task-1", {
    method: "POST",
    headers: {
      cookie: `sid=${bob.id}`,
      origin: "http://127.0.0.1:3312",
      "x-csrf-token": bob.csrf,
    },
  });
  assert.equal(app.handle(request).status, 404);
  assert.equal(app.rows.get("task-1").value, "draft");
});
test("SSRF: hostname과 redirect를 모두 제한한다; 외부 요청은 하지 않는다", async () => {
  for (const url of [
    "http://127.0.0.1/admin",
    "https://developer.mozilla.org.evil.invalid/",
    "https://developer.mozilla.org@evil.invalid/",
  ])
    assert.throws(() => allowedSource(url));
  let calls = 0;
  await assert.rejects(
    fetchSource("https://developer.mozilla.org/", async (_url, options) => {
      calls++;
      assert.equal(options.redirect, "manual");
      return new Response(null, {
        status: 302,
        headers: { location: "http://127.0.0.1" },
      });
    }),
    /REDIRECT/,
  );
  assert.equal(calls, 1);
});
test("로그는 allowlist 필드만 포함한다", () => {
  const result = safeLog({
    requestId: "r-1",
    status: 403,
    code: "DENIED",
    secret: "DUMMY_SECRET_WEEK12",
    submission: "개인 원문",
  });
  assert.deepEqual(result, { requestId: "r-1", status: 403, code: "DENIED" });
  assert.equal(JSON.stringify(result).includes("DUMMY_SECRET_WEEK12"), false);
});
