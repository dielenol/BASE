import assert from "node:assert/strict";
import test from "node:test";
import { registerSearchContract } from "./template/contract.mjs";
import { SearchController } from "./reference/lib/search-controller.ts";
import { SearchController as StartingController } from "./template/lib/search-controller.ts";
import { GET } from "./template/app/api/catalog/route.ts";

registerSearchContract(SearchController, "reference");

test("starter reproduces the reported old-response overwrite", async () => {
  const resolvers = new Map();
  const controller = new StartingController((query) => new Promise((resolve) => resolvers.set(query, resolve)));
  const old = controller.search("R");
  const latest = controller.search("React");
  resolvers.get("React")([]);
  await latest;
  resolvers.get("R")([]);
  await old;
  assert.equal(controller.getState().query, "R");
});

test("real route applies search, optional requirement cards, empty, and HTTP error", async () => {
  const request = (query) => GET(new Request(`http://127.0.0.1/api/catalog?${query}`));
  const matches = await (await request("q=%20rEaCt%20")).json();
  assert.deepEqual(matches.items.map((item) => item.id), ["react-state", "react-error"]);
  const short = await (await request("q=React&short=1")).json();
  assert.deepEqual(short.items.map((item) => item.id), ["react-state"]);
  const ordered = await (await request("q=&order=title")).json();
  assert.deepEqual(ordered.items.map((item) => item.id), ["browser", "css", "react-state", "react-error", "ts"]);
  assert.deepEqual((await (await request("q=missing")).json()).items, []);
  assert.equal((await request("q=React&fail=1")).status, 503);
  assert.equal((await request("q=React")).status, 200);
});
