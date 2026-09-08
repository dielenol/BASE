import test from "node:test";
import assert from "node:assert/strict";
import { transition } from "./transition.mjs";
const allowed = [
  ["assigned", "start", "in_progress"],
  ["in_progress", "submit", "submitted"],
  ["submitted", "verify", "verified"],
  ["submitted", "request_changes", "changes_requested"],
  ["changes_requested", "start", "in_progress"],
];
for (const [status, event, next] of allowed)
  test(`${status} + ${event} → ${next}`, () =>
    assert.deepEqual(transition({ id: "a", status }, event), {
      id: "a",
      status: next,
    }));
test("skip, reverse, unknown state are rejected and input stays unchanged", () => {
  const input = { id: "a", status: "assigned" };
  assert.throws(() => transition(input, "verify"), /금지/);
  assert.throws(
    () => transition({ id: "a", status: "lost" }, "start"),
    /알 수 없는/,
  );
  for (const status of ["toString", "constructor", "__proto__"])
    assert.throws(() => transition({ id: "a", status }, "start"), /알 수 없는/);
  for (const event of ["toString", "constructor", "__proto__"])
    assert.throws(() => transition(input, event), /금지/);
  assert.throws(
    () => transition({ id: "a", status: "verified" }, "start"),
    /금지/,
  );
  transition(input, "start");
  assert.deepEqual(input, { id: "a", status: "assigned" });
  assert.deepEqual(transition(input, "start"), transition(input, "start"));
});
test("public API is minimal", async () =>
  assert.deepEqual(Object.keys(await import("./transition.mjs")), [
    "transition",
  ]));
