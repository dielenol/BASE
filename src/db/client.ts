import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { attachDatabasePool } from "@vercel/functions/db-connections";
import type { Pool } from "pg";

import * as schema from "@/db/schema";
import { RequestContextPool } from "@/db/request-context-pool";

type Database = NodePgDatabase<typeof schema>;
type DatabaseTransaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

function isLoopbackDatabase(connectionString: string) {
  try {
    const hostname = new URL(connectionString).hostname;
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
  } catch {
    return false;
  }
}

export function resolveDatabaseConnectionString(
  connectionString: string,
  isProduction = process.env.NODE_ENV === "production",
) {
  if (!isProduction || isLoopbackDatabase(connectionString)) {
    return connectionString;
  }

  const url = new URL(connectionString);
  url.searchParams.set("sslmode", "verify-full");
  return url.toString();
}

const globalForDatabase = globalThis as typeof globalThis & {
  lifeOsPool?: Pool;
  lifeOsDb?: Database;
};

/**
 * pg emits 'error' on idle clients when the backend drops the connection. Without a
 * listener the EventEmitter rethrows and takes the whole function instance down, so the
 * listener has to exist even though pg already removes the broken client by itself.
 */
export function attachPoolErrorLogging<T extends Pick<Pool, "on">>(pool: T) {
  pool.on("error", (error: Error) => {
    console.error("database_pool_error", {
      name: error.name,
      message: error.message,
    });
  });
  return pool;
}

export function getPool() {
  if (globalForDatabase.lifeOsPool) {
    return globalForDatabase.lifeOsPool;
  }

  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured.");
  }

  const pool = new RequestContextPool({
    connectionString: resolveDatabaseConnectionString(connectionString),
    max: process.env.NODE_ENV === "production" ? 5 : 10,
    // Vercel keeps release waitUntil work alive for this timeout plus 100ms.
    idleTimeoutMillis: process.env.NODE_ENV === "production" ? 6_000 : 20_000,
    connectionTimeoutMillis: 10_000,
  });

  attachPoolErrorLogging(pool);
  attachDatabasePool(pool);

  globalForDatabase.lifeOsPool = pool;

  return pool;
}

export function getDb() {
  if (globalForDatabase.lifeOsDb) {
    return globalForDatabase.lifeOsDb;
  }

  const db = drizzle(getPool(), { schema });

  globalForDatabase.lifeOsDb = db;

  return db;
}

/** Release the checkout even if Drizzle's BEGIN fails before its own finally. */
export async function withReadSnapshot<T>(read: (tx: DatabaseTransaction) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  let connectionError: Error | undefined;
  const onError = (error: Error) => { connectionError = error; };
  // Like Pool.query, retain an error listener while the client is checked out.
  client.on("error", onError);
  try {
    return await drizzle(client, { schema }).transaction(read, {
      isolationLevel: "repeatable read",
      accessMode: "read only",
    });
  } finally {
    client.removeListener("error", onError);
    client.release(connectionError);
  }
}
