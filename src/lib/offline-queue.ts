"use client";

import { openDB } from "idb";

const DATABASE = "life-os-offline";
const STORE = "outbox";

async function getOfflineDb() {
  return openDB(DATABASE, 1, {
    upgrade(database) {
      if (!database.objectStoreNames.contains(STORE)) {
        database.createObjectStore(STORE, { keyPath: "id" });
      }
    },
  });
}

export async function queueInboxTask(title: string) {
  const db = await getOfflineDb();
  const item = {
    id: crypto.randomUUID(),
    type: "task",
    createdAt: new Date().toISOString(),
    payload: { title, status: "inbox" },
  };
  try {
    await db.put(STORE, item);
  } finally {
    db.close();
  }
  return item;
}

export async function flushOfflineTasks() {
  const db = await getOfflineDb();
  const items = await db.getAll(STORE);
  let synced = 0;

  try {
    for (const item of items) {
      if (item.type !== "task") continue;
      try {
        const response = await fetch("/api/v1/tasks", {
          method: "POST",
          headers: { "content-type": "application/json" },
          credentials: "include",
          body: JSON.stringify(item.payload),
        });
        if (!response.ok) break;
        await db.delete(STORE, item.id);
        synced += 1;
      } catch {
        break;
      }
    }
  } finally {
    db.close();
  }

  return synced;
}
