import { test } from "node:test";
import assert from "node:assert/strict";
import { validateProgress } from "./template/lib/frontend-contract.ts";
test("minutes fieldErrors: empty, whitespace, decimal, range and unknown lesson never validate", () => {
  for (const minutes of ["", " ", "abc", "1.5", "0", "601", "-1"]) {
    const result = validateProgress({ lessonId: "http", minutes });
    assert.equal(result.success, false);
    assert.ok(result.fieldErrors.minutes?.length);
  }
  assert.equal(
    validateProgress({ lessonId: "missing", minutes: "25" }).success,
    false,
  );
  assert.equal(
    validateProgress({ lessonId: "http", minutes: "25", userId: "forged" })
      .success,
    false,
  );
  assert.deepEqual(validateProgress({ lessonId: "http", minutes: "25" }).data, {
    lessonId: "http",
    minutes: 25,
  });
});

import { frontendDatabaseUrl } from "./template/lib/frontend-database-url.ts";
test("deployment adapter rejects original DB, wrong branch name/host, missing TLS and mode confusion", () => {
  const host = "ep-demo-pooler.region.aws.neon.tech";
  const url = `postgresql://test:fake@${host}/ax_frontend_preview?sslmode=verify-full`;
  assert.equal(frontendDatabaseUrl(url, "preview", host), url);
  assert.equal(
    frontendDatabaseUrl(
      "postgresql://test:fake@localhost/ax_learning_workshop",
      "local",
    ),
    "postgresql://test:fake@localhost/ax_learning_workshop",
  );
  for (const [value, mode, allow] of [
    ["invalid", "local", ""],
    ["postgresql://test:fake@localhost/ax_learning_os", "local", ""],
    [
      "postgresql://test:fake@localhost/ax_learning_workshop?database=ax_learning_os",
      "local",
      "",
    ],
    [url, "local", host],
    [url, "preview", "other.neon.tech"],
    [url.replace("ax_frontend_preview", "neondb"), "preview", host],
    [url.replace("verify-full", "disable"), "preview", host],
    [url.replace("verify-full", "require"), "preview", host],
    [url + "&ssl=prefer", "preview", host],
    [url + "&host=localhost", "preview", host],
    [url + "&database=ax_learning_os", "preview", host],
    [url + "&sslmode=disable", "preview", host],
    [url, "production", host],
  ])
    assert.throws(() => frontendDatabaseUrl(value, mode, allow));
});
