import {
  NOTIFICATION_DISPATCH_CONTROL_ID,
  NOTIFICATION_OWNER_LOCK_KEY,
} from "@life-os/notification-core";
import { and, eq, sql } from "drizzle-orm";

import { getDb, getPool } from "../src/db/client";
import { notificationDispatchControl, notificationJobs } from "../src/db/schema";

const allowedOwners = ["legacy", "paused", "worker"] as const;
type Owner = (typeof allowedOwners)[number];

const nextOwner = process.argv[2];
const confirmProduction = process.argv.includes("--confirm-production");
if (!allowedOwners.includes(nextOwner as Owner)) {
  throw new Error("Usage: pnpm notifications:owner <legacy|paused|worker> [--confirm-production]");
}

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is not configured.");
if (!isLoopbackDatabase(databaseUrl) && !confirmProduction) {
  throw new Error("A non-local database requires --confirm-production.");
}

const target = nextOwner as Owner;
try {
  const result = await getDb().transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${NOTIFICATION_OWNER_LOCK_KEY}))`,
    );
    const [current] = await tx
      .select({ owner: notificationDispatchControl.owner })
      .from(notificationDispatchControl)
      .where(eq(notificationDispatchControl.id, NOTIFICATION_DISPATCH_CONTROL_ID))
      .limit(1)
      .for("update");
    const currentOwner = current?.owner ?? "legacy";

    if (currentOwner === target) return { previous: currentOwner, owner: target, changed: false };
    if (currentOwner !== "paused" && target !== "paused") {
      throw new Error(`Direct owner transition ${currentOwner} -> ${target} is not allowed. Move through paused.`);
    }
    if (currentOwner === "paused" && target !== "paused") {
      const processing = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(notificationJobs)
        .where(and(eq(notificationJobs.status, "processing"), sql`${notificationJobs.leaseExpiresAt} > now()`));
      if ((processing[0]?.count ?? 0) > 0) {
        throw new Error("Active notification leases remain. Wait for them to finish before changing owner.");
      }
    }

    await tx
      .insert(notificationDispatchControl)
      .values({
        id: NOTIFICATION_DISPATCH_CONTROL_ID,
        owner: target,
        updatedBy: "operator-cli",
      })
      .onConflictDoUpdate({
        target: notificationDispatchControl.id,
        set: { owner: target, updatedBy: "operator-cli", updatedAt: new Date() },
      });
    return { previous: currentOwner, owner: target, changed: true };
  });

  console.log(JSON.stringify({ event: "notification_owner_changed", ...result }));
} finally {
  await getPool().end();
}

function isLoopbackDatabase(connectionString: string) {
  try {
    const hostname = new URL(connectionString).hostname;
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
  } catch {
    return false;
  }
}
