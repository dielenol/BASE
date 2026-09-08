import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import amqp from "amqplib";
import { createClient } from "redis";
import postgres from "postgres";
const sql = postgres("postgresql://lab:lab@127.0.0.1:55442/operations_lab", {
  max: 3,
});
const redis = createClient({
  url: "redis://127.0.0.1:56379",
  socket: { reconnectStrategy: false },
});
redis.on("error", () => {});
const runId = randomUUID(),
  key = `lab:${runId}:product:1`,
  floor = key + ":version";
let connection, channel;
const queue = `jobs.${runId}`,
  dead = queue + ".dlq",
  dlx = queue + ".dlx";
const observations = { runId, cache: [], jobs: [] };
async function readProduct(afterRead) {
  const cached = await redis.get(key);
  if (cached) {
    observations.cache.push("hit");
    return JSON.parse(cached);
  }
  observations.cache.push("miss");
  const [product] = await sql`SELECT * FROM products WHERE id=1`;
  if (afterRead) await afterRead();
  // Publish only if no writer has advanced the version while this read was in flight.
  await redis.eval(
    "local v=tonumber(redis.call('GET',KEYS[2]) or '-1'); if tonumber(ARGV[1])>=v then redis.call('SET',KEYS[1],ARGV[2],'EX',60); return 1 end; return 0",
    {
      keys: [key, floor],
      arguments: [String(product.version), JSON.stringify(product)],
    },
  );
  return product;
}
async function invalidate(product) {
  await redis.eval(
    "local v=tonumber(redis.call('GET',KEYS[2]) or '-1'); if tonumber(ARGV[1])>v then redis.call('SET',KEYS[2],ARGV[1],'EX',120) end; redis.call('DEL',KEYS[1]); return 1",
    { keys: [key, floor], arguments: [String(product.version)] },
  );
}
async function writePrice(price) {
  const [product] =
    await sql`UPDATE products SET price=${price}, version=version+1 WHERE id=1 RETURNING *`;
  await invalidate(product);
  return product;
}
async function applyJob(job) {
  if (job.fail) throw new Error("INJECTED_DEPENDENCY_FAILURE");
  const hash = createHash("sha256")
    .update(
      JSON.stringify({ productId: job.productId, quantity: job.quantity }),
    )
    .digest("hex");
  const changed = await sql.begin(async (tx) => {
    const inserted =
      await tx`INSERT INTO processed_jobs (id,payload_hash) VALUES (${job.id},${hash}) ON CONFLICT DO NOTHING RETURNING id`;
    if (!inserted.length) {
      const [previous] =
        await tx`SELECT payload_hash FROM processed_jobs WHERE id=${job.id}`;
      if (previous.payload_hash !== hash)
        throw new Error("IDEMPOTENCY_CONFLICT");
      return false;
    }
    const updated =
      await tx`UPDATE products SET stock=stock+${job.quantity},version=version+1 WHERE id=${job.productId} RETURNING id`;
    if (!updated.length) throw new Error("PRODUCT_NOT_FOUND");
    await tx`INSERT INTO job_effects VALUES (${job.id},${job.productId},${job.quantity})`;
    return true;
  });
  // Retry after DB commit also repeats invalidation, even when the durable effect was already recorded.
  const [current] = await sql`SELECT * FROM products WHERE id=${job.productId}`;
  await invalidate(current);
  return changed;
}
try {
  await redis.connect();
  const [initial] = await sql`SELECT * FROM products WHERE id=1`;
  assert.equal((await readProduct()).price, initial.price);
  assert.equal((await readProduct()).price, initial.price);
  await writePrice(initial.price + 100);
  assert.equal(await redis.get(key), null);
  assert.equal((await readProduct()).price, initial.price + 100);
  await redis.del(key);
  await readProduct(() => writePrice(initial.price + 200));
  assert.equal(
    await redis.get(key),
    null,
    "older in-flight read must not refill cache after invalidation",
  );
  assert.equal((await readProduct()).price, initial.price + 200);
  connection = await amqp.connect("amqp://lab:lab@127.0.0.1:55672");
  channel = await connection.createConfirmChannel();
  await channel.assertExchange(dlx, "direct", { durable: true });
  await channel.assertQueue(dead, { durable: true });
  await channel.bindQueue(dead, dlx, "failed");
  await channel.assertQueue(queue, {
    durable: true,
    arguments: {
      "x-dead-letter-exchange": dlx,
      "x-dead-letter-routing-key": "failed",
    },
  });
  await channel.prefetch(1);
  let requeuedAfterCommit = false;
  let completed = 0;
  let settle, reject;
  const done = new Promise((resolve, fail) => {
    settle = resolve;
    reject = fail;
  });
  const watchdog = setTimeout(
    () => reject(new Error("consumer did not finish within 10 seconds")),
    10000,
  );
  const consumer = await channel.consume(
    queue,
    async (message) => {
      if (!message) return;
      try {
        const job = JSON.parse(message.content.toString());
        const attempt = Number(message.properties.headers?.attempt ?? 0);
        try {
          const changed = await applyJob(job);
          observations.jobs.push({
            id: job.id,
            attempt,
            redelivered: message.fields.redelivered,
            changed,
          });
          if (changed && !requeuedAfterCommit) {
            requeuedAfterCommit = true;
            channel.nack(message, false, true);
            return;
          }
          channel.ack(message);
          completed++;
        } catch (error) {
          observations.jobs.push({ id: job.id, attempt, error: error.message });
          if (attempt < 1) {
            channel.sendToQueue(queue, message.content, {
              persistent: true,
              messageId: job.id,
              headers: { attempt: attempt + 1 },
            });
            await channel.waitForConfirms();
            channel.ack(message);
          } else {
            channel.nack(message, false, false);
            completed++;
          }
        }
        if (completed === 3) settle();
      } catch (error) {
        reject(error);
      }
    },
    { noAck: false },
  );
  const good = { id: runId + "-good", productId: 1, quantity: 3 };
  const bad = { id: runId + "-bad", productId: 1, quantity: 4, fail: true };
  for (const job of [good, good, bad])
    channel.sendToQueue(queue, Buffer.from(JSON.stringify(job)), {
      persistent: true,
      messageId: job.id,
      headers: { attempt: 0 },
    });
  await channel.waitForConfirms();
  try {
    await done;
  } finally {
    clearTimeout(watchdog);
    await channel.cancel(consumer.consumerTag);
  }
  let deadMessage;
  for (let i = 0; i < 20 && !deadMessage; i++) {
    deadMessage = await channel.get(dead, { noAck: false });
    if (!deadMessage) await new Promise((r) => setTimeout(r, 25));
  }
  assert.ok(deadMessage, "failed job must reach DLQ");
  assert.equal(JSON.parse(deadMessage.content).id, bad.id);
  const [effect] =
    await sql`SELECT count(*)::int AS count FROM job_effects WHERE job_id=${good.id}`;
  const [product] = await sql`SELECT * FROM products WHERE id=1`;
  assert.equal(effect.count, 1);
  assert.equal(product.stock, initial.stock + 3);
  assert.equal((await readProduct()).stock, product.stock);
  assert.ok(
    observations.jobs.some(
      (row) => row.redelivered === true && row.changed === false,
    ),
  );
  assert.deepEqual(
    observations.jobs
      .filter((row) => row.id === bad.id)
      .map((row) => row.attempt),
    [0, 1],
  );
  await assert.rejects(
    () => applyJob({ ...good, quantity: 99 }),
    /IDEMPOTENCY_CONFLICT/,
  );
  // Repair the demonstrated cause, confirm republish, THEN acknowledge the DLQ delivery.
  const repaired = { ...JSON.parse(deadMessage.content), fail: false };
  channel.sendToQueue(queue, Buffer.from(JSON.stringify(repaired)), {
    persistent: true,
    messageId: repaired.id,
    headers: { attempt: 0 },
  });
  await channel.waitForConfirms();
  channel.ack(deadMessage);
  let replayConsumer;
  await new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("DLQ replay timeout")),
      5000,
    );
    channel
      .consume(
        queue,
        async (message) => {
          if (!message) return;
          try {
            const changed = await applyJob(JSON.parse(message.content));
            channel.ack(message);
            clearTimeout(timer);
            assert.equal(changed, true);
            resolve();
          } catch (error) {
            clearTimeout(timer);
            reject(error);
          }
        },
        { noAck: false },
      )
      .then((value) => {
        replayConsumer = value;
      }, reject);
  });
  if (replayConsumer) await channel.cancel(replayConsumer.consumerTag);
  const [recovered] = await sql`SELECT stock FROM products WHERE id=1`;
  assert.equal(recovered.stock, initial.stock + 7);
  assert.equal((await readProduct()).stock, recovered.stock);
  const [replayed] =
    await sql`SELECT count(*)::int AS count FROM job_effects WHERE job_id=${bad.id}`;
  assert.equal(replayed.count, 1);
  console.log(
    JSON.stringify(
      {
        ...observations,
        deadLetter: bad.id,
        effects: effect.count,
        stockBefore: initial.stock,
        stockAfter: product.stock,
        replayedEffects: replayed.count,
        recoveredStock: recovered.stock,
        passed: true,
      },
      null,
      2,
    ),
  );
} finally {
  try {
    if (channel) {
      if (!process.argv.includes("--keep-queues")) {
        await channel.deleteQueue(queue);
        await channel.deleteQueue(dead);
        await channel.deleteExchange(dlx);
      }
      await channel.close();
    }
  } finally {
    if (connection) await connection.close();
    if (redis.isOpen) {
      await redis.del([key, floor]);
      await redis.quit();
    }
    await sql.end();
  }
}
