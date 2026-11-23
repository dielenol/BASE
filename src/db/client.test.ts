import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";

import { attachPoolErrorLogging, getPool, resolveDatabaseConnectionString, withReadSnapshot } from "@/db/client";
import { RequestContextPool } from "@/db/request-context-pool";

describe("resolveDatabaseConnectionString", () => {
  it("keeps local database URLs unchanged", () => {
    const connectionString = "postgresql://life_os:life_os@127.0.0.1:55432/life_os_test";

    expect(resolveDatabaseConnectionString(connectionString, true)).toBe(connectionString);
  });

  it("keeps non-production remote URLs unchanged", () => {
    const connectionString = "postgresql://user:secret@example.com/database?sslmode=require";

    expect(resolveDatabaseConnectionString(connectionString, false)).toBe(connectionString);
  });

  it("uses verified TLS for production remote databases", () => {
    const connectionString =
      "postgresql://user:secret@example.com/database?sslmode=require&channel_binding=require";

    const resolved = new URL(resolveDatabaseConnectionString(connectionString, true));

    expect(resolved.searchParams.get("sslmode")).toBe("verify-full");
    expect(resolved.searchParams.get("channel_binding")).toBe("require");
  });
});

describe("attachPoolErrorLogging", () => {
  it("keeps idle client errors from crashing the process", () => {
    const pool = new EventEmitter();
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);

    attachPoolErrorLogging(pool as unknown as Parameters<typeof attachPoolErrorLogging>[0]);

    expect(() =>
      pool.emit("error", new Error("terminating connection due to administrator command")),
    ).not.toThrow();
    expect(error).toHaveBeenCalledWith("database_pool_error", {
      name: "Error",
      message: "terminating connection due to administrator command",
    });

    error.mockRestore();
  });
});

it("releases a snapshot checkout when BEGIN fails before the transaction body starts", async () => {
  const previousPool = Reflect.get(globalThis, "lifeOsPool");
  const failure = new Error("connection terminated during BEGIN");
  const client = Object.assign(new EventEmitter(), {
    query: vi.fn().mockImplementation(async () => { client.emit("error", failure); throw failure; }),
    release: vi.fn(),
  });
  const read = vi.fn();
  Reflect.set(globalThis, "lifeOsPool", { connect: vi.fn().mockResolvedValue(client) });
  try {
    await expect(withReadSnapshot(read)).rejects.toMatchObject({ cause: failure });
    expect(read).not.toHaveBeenCalled();
    expect(client.release).toHaveBeenCalledOnce();
    expect(client.release).toHaveBeenCalledWith(failure);
    expect(client.listenerCount("error")).toBe(0);
  } finally {
    if (previousPool === undefined) Reflect.deleteProperty(globalThis, "lifeOsPool");
    else Reflect.set(globalThis, "lifeOsPool", previousPool);
  }
});

describe("production database pool cleanup", () => {
  it("settles installed Vercel release waitUntil work before 30 seconds after a late stream read", async () => {
    vi.useFakeTimers();
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DATABASE_URL", "postgresql://test:test@127.0.0.1:55432/test");
    vi.stubEnv("VERCEL_URL", "life-os.test");
    vi.stubEnv("VERCEL_REGION", "icn1");
    const contextKey = Symbol.for("@vercel/request-context");
    const previousContext = Reflect.get(globalThis, contextKey);
    const previousPool = Reflect.get(globalThis, "lifeOsPool");
    const pending: Promise<unknown>[] = [];
    Reflect.set(globalThis, contextKey, { get: () => ({ waitUntil: (promise: Promise<unknown>) => pending.push(promise) }) });
    Reflect.deleteProperty(globalThis, "lifeOsPool");
    const started = Date.now();
    const pool = getPool();
    try {
      expect(pool).toBeInstanceOf(RequestContextPool);
      // Exercise the installed attachDatabasePool listener without opening a DB connection.
      await vi.advanceTimersByTimeAsync(20_000);
      pool.emit("release");
      expect(pending).toHaveLength(1);
      let settledAt: number | undefined;
      void Promise.all(pending).then(() => { settledAt = Date.now(); });
      await vi.advanceTimersByTimeAsync(6_099);
      expect(settledAt).toBeUndefined();
      await vi.advanceTimersByTimeAsync(1);
      expect(settledAt).toBe(started + 26_100);
      expect(settledAt! - started).toBeLessThan(30_000);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      await pool.end();
      if (previousPool === undefined) Reflect.deleteProperty(globalThis, "lifeOsPool");
      else Reflect.set(globalThis, "lifeOsPool", previousPool);
      if (previousContext === undefined) Reflect.deleteProperty(globalThis, contextKey);
      else Reflect.set(globalThis, contextKey, previousContext);
      vi.unstubAllEnvs();
      vi.useRealTimers();
    }
  });
});
