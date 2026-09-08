import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "./auth-server.mjs";
async function fixture(t, options) {
  const server = createServer(options);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(
    () =>
      new Promise((r) => {
        server.closeAllConnections();
        server.close(r);
      }),
  );
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}
async function login(base, username) {
  const r = await fetch(base + "/sessions", {
    method: "POST",
    body: JSON.stringify({ username, password: username + "-lab-only" }),
  });
  assert.equal(r.status, 201);
  const cookie = r.headers.get("set-cookie").split(";")[0];
  assert.ok(r.headers.get("set-cookie").includes("HttpOnly"));
  return { cookie, csrf: (await r.json()).csrf };
}
test("역할 문자열 위조·NaN 만료 토큰·클라이언트 admin 필드는 권한을 만들지 못한다", async (t) => {
  const { base } = await fixture(t);
  for (const token of ["alice.admin.NaN", "alice.admin.9999999999999"])
    assert.equal(
      (
        await fetch(base + "/admin/reports", {
          headers: { authorization: "Bearer " + token, cookie: "sid=" + token },
        })
      ).status,
      401,
    );
  const injected = await fetch(base + "/sessions", {
    method: "POST",
    body: JSON.stringify({
      username: "bob",
      password: "bob-lab-only",
      role: "admin",
    }),
  });
  assert.equal(injected.status, 422);
  const bob = await login(base, "bob");
  assert.equal(
    (await fetch(base + "/admin/reports", { headers: { cookie: bob.cookie } }))
      .status,
    403,
  );
  assert.equal(
    (
      await fetch(base + "/documents/doc-1", {
        headers: { cookie: bob.cookie },
      })
    ).status,
    403,
  );
});
test("서버 세션 정상·만료·회수와 CSRF 로그아웃 경계", async (t) => {
  let clock = 0;
  const { base } = await fixture(t, { now: () => clock });
  const alice = await login(base, "alice");
  assert.equal(
    (
      await fetch(base + "/admin/reports", {
        headers: { cookie: alice.cookie },
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await fetch(base + "/logout", {
        method: "POST",
        headers: { cookie: alice.cookie },
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await fetch(base + "/logout", {
        method: "POST",
        headers: { cookie: alice.cookie, "x-csrf-token": alice.csrf },
      })
    ).status,
    204,
  );
  assert.equal(
    (
      await fetch(base + "/admin/reports", {
        headers: { cookie: alice.cookie },
      })
    ).status,
    401,
  );
  const fresh = await login(base, "alice");
  clock = 60_000;
  assert.equal(
    (
      await fetch(base + "/admin/reports", {
        headers: { cookie: fresh.cookie },
      })
    ).status,
    401,
  );
});
test("서버의 역할 회수는 기존 세션에도 즉시 반영하고 잘못된 JSON은 서버를 중단하지 않는다", async (t) => {
  const { base, server } = await fixture(t);
  const alice = await login(base, "alice");
  server.lab.users.get("alice").role = "member";
  assert.equal(
    (
      await fetch(base + "/admin/reports", {
        headers: { cookie: alice.cookie },
      })
    ).status,
    403,
  );
  for (const raw of ["null", "[]"])
    assert.equal(
      (await fetch(base + "/sessions", { method: "POST", body: raw })).status,
      422,
    );
  assert.equal(
    (await fetch(base + "/sessions", { method: "POST", body: "{" })).status,
    400,
  );
});
