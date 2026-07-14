import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import * as schema from "@/db/schema";

type Database = NodePgDatabase<typeof schema>;

function isLoopbackDatabase(connectionString: string) {
  try {
    const hostname = new URL(connectionString).hostname;
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
  } catch {
    return false;
  }
}

const globalForDatabase = globalThis as typeof globalThis & {
  lifeOsPool?: Pool;
  lifeOsDb?: Database;
};

export function getPool() {
  if (globalForDatabase.lifeOsPool) {
    return globalForDatabase.lifeOsPool;
  }

  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured.");
  }

  const pool = new Pool({
    connectionString,
    max: process.env.NODE_ENV === "production" ? 5 : 10,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 10_000,
    ssl:
      process.env.NODE_ENV === "production" && !isLoopbackDatabase(connectionString)
        ? { rejectUnauthorized: false }
        : undefined,
  });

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
