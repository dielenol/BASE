import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "./server.mjs";
let s, b;
test.before(async () => {
  s = createServer();
  await new Promise((r) => s.listen(0, "127.0.0.1", r));
  b = `http://127.0.0.1:${s.address().port}`;
});
test.after(() => s.close());
test("document and core assets have useful content types", async () => {
  for (const [p, t] of [
    ["/", "text/html"],
    ["/site.css", "text/css"],
    ["/site.js", "text/javascript"],
  ]) {
    const r = await fetch(b + p);
    assert.equal(r.status, 200);
    assert.match(r.headers.get("content-type"), new RegExp(t));
  }
});
