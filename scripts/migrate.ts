import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";

import { getPool } from "../src/db/client";
import * as schema from "../src/db/schema";

const migrationLockKey = "life-os:drizzle-migrations";
const pool = getPool();
const client = await pool.connect();
let locked = false;

try {
  await client.query("select pg_advisory_lock(hashtext($1))", [
    migrationLockKey,
  ]);
  locked = true;
  await migrate(drizzle(client, { schema }), {
    migrationsFolder: "drizzle",
  });
  console.log("Database migrations applied.");
} finally {
  if (locked) {
    await client
      .query("select pg_advisory_unlock(hashtext($1))", [migrationLockKey])
      .catch(() => undefined);
  }
  client.release();
  await pool.end();
}
