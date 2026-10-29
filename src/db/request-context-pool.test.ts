import { AsyncLocalStorage } from "node:async_hooks";
import { createServer, type AddressInfo, type Socket } from "node:net";
import { attachDatabasePool } from "@vercel/functions/db-connections";
import { afterEach, describe, expect, it, vi } from "vitest";

import { RequestContextPool } from "@/db/request-context-pool";

function message(type: string, payload: Buffer) {
  const bytes = Buffer.alloc(5 + payload.length);
  bytes.write(type, 0);
  bytes.writeInt32BE(4 + payload.length, 1);
  payload.copy(bytes, 5);
  return bytes;
}

/** Real pg TCP callbacks, with a private protocol fixture instead of a database. */
async function fixture(rejectStartup = false) {
  const sockets = new Set<Socket>();
  const commands: string[] = [];
  let connections = 0;
  const ready = message("Z", Buffer.from("I"));
  const failure = message("E", Buffer.from("SERROR\0CXX000\0Mfixture_query_failure\0\0"));
  const server = createServer((socket) => {
    connections += 1;
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    let startup = true;
    let buffer: Buffer = Buffer.alloc(0);
    socket.on("data", (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      while (true) {
        if (startup) {
          if (buffer.length < 4 || buffer.length < buffer.readInt32BE()) return;
          buffer = buffer.subarray(buffer.readInt32BE());
          startup = false;
          if (rejectStartup) { socket.end(failure); return; }
          socket.write(Buffer.concat([message("R", Buffer.alloc(4)), ready]));
        } else {
          if (buffer.length < 5 || buffer.length < 1 + buffer.readInt32BE(1)) return;
          const type = String.fromCharCode(buffer[0]);
          const payload = buffer.subarray(5, 1 + buffer.readInt32BE(1));
          buffer = buffer.subarray(1 + buffer.readInt32BE(1));
          if (type === "X") { socket.end(); return; }
          if (type !== "Q") { socket.destroy(new Error("unexpected_fixture_protocol")); return; }
          const query = payload.toString().replace(/\0$/, "");
          commands.push(query);
          socket.write(Buffer.concat([query === "fixture_error" ? failure : message("C", Buffer.from("SELECT 0\0")), ready]));
        }
      }
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const pool = new RequestContextPool({
    host: "127.0.0.1", port: (server.address() as AddressInfo).port,
    user: "fixture", database: "fixture", password: "", ssl: false,
    max: 1, idleTimeoutMillis: 6_000, connectionTimeoutMillis: 2_000,
  });
  return {
    pool, commands, connections: () => connections,
    async close() {
      await pool.end();
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    },
  };
}

afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

describe("request context on pooled database checkout", () => {
  it("attributes reused TCP query releases and Vercel cleanup to each requesting context", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    vi.setSystemTime(0);
    vi.stubEnv("VERCEL_URL", "fixture.test");
    vi.stubEnv("VERCEL_REGION", "test");
    type RequestScope = { label: "A" | "B"; waitUntil: (promise: Promise<unknown>) => void };
    const contexts = new AsyncLocalStorage<RequestScope>();
    const pending = { A: [] as Promise<unknown>[], B: [] as Promise<unknown>[] };
    const settled: { label: string; at: number }[] = [];
    const releases: (string | undefined)[] = [];
    const scope = (label: "A" | "B"): RequestScope => ({ label, waitUntil(promise) {
      pending[label].push(promise);
      void promise.then(() => settled.push({ label, at: Date.now() }));
    } });
    const key = Symbol.for("@vercel/request-context");
    const previous = Reflect.get(globalThis, key);
    Reflect.set(globalThis, key, { get: () => contexts.getStore() });
    const db = await fixture();
    db.pool.on("release", () => releases.push(contexts.getStore()?.label));
    attachDatabasePool(db.pool);
    try {
      for (const [label, at] of [["A", 20_000], ["B", 22_000], ["B", 24_000], ["B", 29_000]] as const) {
        await vi.advanceTimersByTimeAsync(at - Date.now());
        await contexts.run(scope(label), () => db.pool.query("select 1"));
      }
      await Promise.resolve();
      expect(db.connections()).toBe(1);
      expect(releases).toEqual(["A", "B", "B", "B"]);
      expect(pending.A).toHaveLength(1);
      expect(pending.B).toHaveLength(3);
      expect(settled.filter((item) => item.label === "A")).toEqual([{ label: "A", at: 22_000 }]);
      await vi.advanceTimersByTimeAsync(6_100);
      expect(settled.at(-1)).toEqual({ label: "B", at: 35_100 });
      expect(db.pool.totalCount).toBe(0); // Native pg idle eviction remains active.
    } finally {
      await db.close();
      if (previous === undefined) Reflect.deleteProperty(globalThis, key);
      else Reflect.set(globalThis, key, previous);
    }
  });

  it("keeps a queued callback checkout and its done alias in the waiting request context", async () => {
    const contexts = new AsyncLocalStorage<string>();
    const releases: (string | undefined)[] = [];
    const db = await fixture();
    db.pool.on("release", () => releases.push(contexts.getStore()));
    try {
      const first = await contexts.run("A", () => db.pool.connect());
      let checkoutScope: string | undefined;
      const waiting = contexts.run("B", () => new Promise<void>((resolve, reject) => {
        db.pool.connect((error, client, done) => {
          if (error || !client) { reject(error); return; }
          checkoutScope = contexts.getStore();
          expect(done).toBe(client.release);
          contexts.run("outside", () => done());
          expect(() => done()).toThrow("Release called on client which has already been released");
          resolve();
        });
      }));
      expect(db.pool.waitingCount).toBe(1);
      contexts.run("outside", () => first.release());
      await waiting;
      expect(checkoutScope).toBe("B");
      expect(releases).toEqual(["A", "B"]);
      expect(db.connections()).toBe(1);
    } finally { await db.close(); }
  });

  it("preserves Promise checkouts, transaction query use and release guards after reuse", async () => {
    const contexts = new AsyncLocalStorage<string>();
    const releases: (string | undefined)[] = [];
    const db = await fixture();
    db.pool.on("release", () => releases.push(contexts.getStore()));
    try {
      await contexts.run("A", () => db.pool.query("warmup"));
      const client = await contexts.run("B", () => db.pool.connect());
      await client.query("BEGIN");
      await client.query("select 1");
      await client.query("ROLLBACK");
      contexts.run("outside", () => client.release());
      expect(() => client.release()).toThrow("Release called on client which has already been released");
      expect(db.commands).toEqual(["warmup", "BEGIN", "select 1", "ROLLBACK"]);
      expect(releases).toEqual(["A", "B"]);
      expect(db.connections()).toBe(1);
    } finally { await db.close(); }
  });

  it.each([true, new Error("discard_fixture")])("forwards release(%s) and removes the discarded client", async (discard) => {
    const contexts = new AsyncLocalStorage<string>();
    const releases: { error: unknown; label: string | undefined }[] = [];
    const db = await fixture();
    db.pool.on("release", (error) => releases.push({ error, label: contexts.getStore() }));
    try {
      const client = await contexts.run("owner", () => db.pool.connect());
      contexts.run("outside", () => client.release(discard));
      expect(releases).toEqual([{ error: discard, label: "owner" }]);
      expect(db.pool.totalCount).toBe(0);
      await db.pool.query("fresh");
      expect(db.connections()).toBe(2);
    } finally { await db.close(); }
  });

  it("propagates query errors and releases a reused client in the query's context", async () => {
    const contexts = new AsyncLocalStorage<string>();
    const releases: (string | undefined)[] = [];
    const db = await fixture();
    db.pool.on("release", () => releases.push(contexts.getStore()));
    try {
      await contexts.run("A", () => db.pool.query("warmup"));
      await expect(contexts.run("B", () => db.pool.query("fixture_error"))).rejects.toThrow("fixture_query_failure");
      expect(releases).toEqual(["A", "B"]);
      expect(db.pool.totalCount).toBe(0);
    } finally { await db.close(); }
  });

  it("preserves Promise and callback connection errors without inventing a client", async () => {
    const contexts = new AsyncLocalStorage<string>();
    const db = await fixture(true);
    try {
      await expect(db.pool.connect()).rejects.toThrow("fixture_query_failure");
      await contexts.run("owner", () => new Promise<void>((resolve, reject) => {
        db.pool.connect((error, client, done) => {
          try {
            expect(error?.message).toBe("fixture_query_failure");
            expect(client).toBeUndefined();
            expect(contexts.getStore()).toBe("owner");
            expect(() => done()).not.toThrow();
            resolve();
          } catch (failure) { reject(failure); }
        });
      }));
      expect(db.pool.totalCount).toBe(0);
    } finally { await db.close(); }
  });
});
