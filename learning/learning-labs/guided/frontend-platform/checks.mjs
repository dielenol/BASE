import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createLabServer } from "./server.mjs";

for (const pageSize of [2, 3])
  test(`pageSize=${pageSize}: search, empty, failure, pagination and isolated optimistic concurrency`, async () => {
    const server = createLabServer({ pageSize });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const origin = `http://127.0.0.1:${server.address().port}`;
    try {
      const get = async (query) =>
        (await fetch(`${origin}/api/items?${query}`)).json();
      assert.equal((await get("q=HTML")).items[0].id, 2);
      assert.equal((await get("q=absent")).total, 0);
      assert.equal((await get("page=2")).pageSize, pageSize);
      assert.deepEqual(
        (await get("page=2")).items.map((item) => item.id),
        pageSize === 2 ? [3, 4] : [4],
      );
      assert.equal((await fetch(`${origin}/api/items?q=error`)).status, 503);
      const patch = (body, suffix = "", customOrigin = origin) =>
        fetch(`${origin}/api/items/1${suffix}`, {
          method: "PATCH",
          headers: { origin: customOrigin, "content-type": "application/json" },
          body: JSON.stringify(body),
        });
      assert.equal(
        (await patch({ done: true, version: 1 }, "?fail=1")).status,
        503,
      );
      assert.equal((await get("q=HTTP")).items[0].done, false);
      assert.equal(
        (await patch({ done: true, version: 1 }, "", "https://foreign.test"))
          .status,
        403,
      );
      assert.equal(
        (await patch({ done: true, version: 1, userId: "forged" })).status,
        400,
      );
      const writes = await Promise.all([
        patch({ done: true, version: 1 }),
        patch({ done: false, version: 1 }),
      ]);
      assert.deepEqual(
        writes.map((response) => response.status).sort(),
        [200, 409],
      );
      assert.equal((await get("q=HTTP")).items[0].version, 2);
    } finally {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  });
