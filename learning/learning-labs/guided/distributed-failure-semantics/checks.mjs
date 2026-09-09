import assert from "node:assert/strict";
import test from "node:test";
import { BoundedQueue, QueueFull, createVersionedConsumer } from "./queue.mjs";

test("burst is rejected at capacity then admission recovers after work finishes", async () => {
  const queue = new BoundedQueue({ capacity: 3, concurrency: 1 });
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const executed = [];
  const jobs = [0, 1, 2].map((id) =>
    queue.submit(async () => {
      await gate;
      executed.push(id);
    }),
  );
  assert.equal(queue.size, 3);
  await assert.rejects(
    queue.submit(() => executed.push(99)),
    QueueFull,
  );
  release();
  await Promise.all(jobs);
  await queue.submit(() => executed.push(3));
  assert.deepEqual(executed, [0, 1, 2, 3]);
});

test("worker failure releases capacity instead of blocking every later task", async () => {
  const queue = new BoundedQueue({ capacity: 2 });
  const failed = queue.submit(() => {
    throw new Error("DEPENDENCY_FAILED");
  });
  const recovered = queue.submit(() => "ok");
  await assert.rejects(failed, /DEPENDENCY_FAILED/);
  assert.equal(await recovered, "ok");
  assert.throws(() => new BoundedQueue({ capacity: 0 }), /INVALID_CAPACITY/);
});

test("out-of-order and unknown schema never silently apply, redelivery has one effect", () => {
  const consumer = createVersionedConsumer();
  const first = { id: "job-1", sequence: 1, schemaVersion: 1, delta: 3 };
  const second = { id: "job-2", sequence: 2, schemaVersion: 1, delta: 4 };
  assert.throws(() => consumer.apply(second), /ORDER_CONFLICT/);
  assert.deepEqual(consumer.read(), { version: 0, value: 0, effects: 0 });
  consumer.apply(first);
  assert.equal(consumer.apply(first).duplicate, true);
  assert.throws(
    () => consumer.apply({ ...first, delta: 99 }),
    /IDEMPOTENCY_CONFLICT/,
  );
  assert.throws(
    () => consumer.apply({ ...second, schemaVersion: 2 }),
    /UNSUPPORTED_SCHEMA/,
  );
  consumer.apply(second);
  assert.deepEqual(consumer.read(), { version: 2, value: 7, effects: 2 });
  assert.throws(
    () => consumer.apply({ ...first, id: "new-id" }),
    /ORDER_CONFLICT/,
  );
});
