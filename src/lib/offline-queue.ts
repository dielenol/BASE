"use client";

import { openDB } from "idb";

const DATABASE = "life-os-offline";
const STORE = "outbox";

export type OfflineInboxTask = {
  id: string;
  type: "task";
  createdAt: string;
  payload: { title: string; status: "inbox" };
};

export type SyncedOfflineTask = {
  queueId: string;
  task: { id: string; title: string };
};

let activeFlush: Promise<SyncedOfflineTask[]> | null = null;

async function getOfflineDb() {
  return openDB(DATABASE, 1, {
    upgrade(database) {
      if (!database.objectStoreNames.contains(STORE)) {
        database.createObjectStore(STORE, { keyPath: "id" });
      }
    },
  });
}

export async function queueInboxTask(title: string, id = crypto.randomUUID()) {
  const db = await getOfflineDb();
  const item: OfflineInboxTask = {
    id,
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

export async function listOfflineTasks() {
  const db = await getOfflineDb();
  try {
    const items = await db.getAll(STORE) as OfflineInboxTask[];
    return items
      .filter((item) => item.type === "task")
      .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  } finally {
    db.close();
  }
}

export function flushOfflineTasks() {
  if (activeFlush) return activeFlush;

  activeFlush = runOfflineTaskFlush().finally(() => {
    activeFlush = null;
  });
  return activeFlush;
}

async function runOfflineTaskFlush() {
  const db = await getOfflineDb();
  const items = await db.getAll(STORE) as OfflineInboxTask[];
  const synced: SyncedOfflineTask[] = [];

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
        const payload = await response.json() as {
          task?: { id?: unknown; title?: unknown };
        };
        if (typeof payload.task?.id !== "string" || typeof payload.task.title !== "string") {
          break;
        }
        await db.delete(STORE, item.id);
        synced.push({
          queueId: item.id,
          task: { id: payload.task.id, title: payload.task.title },
        });
      } catch {
        break;
      }
    }
  } finally {
    db.close();
  }

  return synced;
}
