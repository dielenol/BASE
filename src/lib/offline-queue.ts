"use client";

import { openDB } from "idb";

const DATABASE = "life-os-offline";
const LEGACY_STORE = "outbox";
const STORE = "user-outbox";
const MAX_AUTOMATIC_ATTEMPTS = 5;
const CHANGE_CHANNEL = "life-os-offline-queue";

export type OfflineInboxTask = {
  id: string;
  userId: string;
  type: "task";
  createdAt: string;
  payload: { title: string; status: "inbox"; clientRequestId: string };
  attempts: number;
  state: "queued" | "failed";
  lastError?: string;
  nextAttemptAt?: number;
};
export type LegacyOfflineTask = { id: string; type: "task"; createdAt: string; payload: { title: string; status: "inbox" } };
export type SyncedOfflineTask = { queueId: string; task: { id: string; title: string } };
type OfflineFlushResult = { synced: SyncedOfflineTask[]; sessionExpired: boolean };
type QueueChange =
  | { type: "write"; userId?: string; legacy?: true }
  | { type: "flush"; userId: string; saved: boolean; sessionExpiredAt?: number };
type QueueListener = (change: QueueChange, remote: boolean) => void;

const activeFlushes = new Map<string, Promise<OfflineFlushResult>>();
const controllers = new Map<string, AbortController>();
const queueListeners = new Set<QueueListener>();
let queueChannel: BroadcastChannel | undefined;

function openQueueChannel() {
  if (typeof window !== "undefined" && typeof BroadcastChannel !== "undefined") {
    try { return new BroadcastChannel(CHANGE_CHANNEL); }
    catch { /* Foreground and online events still recover missed changes. */ }
  }
}

export function subscribeOfflineQueue(userId: string, onChange: QueueListener) {
  const listener: QueueListener = (change, remote) => {
    if (change.userId === userId || (change.type === "write" && change.legacy)) onChange(change, remote);
  };
  queueListeners.add(listener);
  if (!queueChannel) {
    queueChannel = openQueueChannel();
    queueChannel?.addEventListener("message", (event: MessageEvent<QueueChange>) => {
      if (event.data?.type !== "write" && event.data?.type !== "flush") return;
      for (const listener of queueListeners) listener(event.data, true);
    });
  }
  return () => {
    queueListeners.delete(listener);
    if (queueListeners.size === 0) {
      queueChannel?.close();
      queueChannel = undefined;
    }
  };
}

function publishQueueChange(change: QueueChange) {
  for (const listener of queueListeners) listener(change, false);
  const channel = queueChannel ?? openQueueChannel();
  try { channel?.postMessage(change); }
  catch { /* The durable write already succeeded. */ }
  finally { if (channel !== queueChannel) channel?.close(); }
}

async function getOfflineDb() {
  let blocked = false;
  let rejectBlocked!: (error: Error) => void;
  const unavailable = new Promise<never>((_resolve, reject) => { rejectBlocked = reject; });
  const opening = openDB(DATABASE, 2, {
    upgrade(database) {
      if (!database.objectStoreNames.contains(LEGACY_STORE)) database.createObjectStore(LEGACY_STORE, { keyPath: "id" });
      if (!database.objectStoreNames.contains(STORE)) database.createObjectStore(STORE, { keyPath: ["userId", "id"] });
    },
    blocked() {
      blocked = true;
      rejectBlocked(new Error("이전 버전의 BASE 탭을 닫은 뒤 저장소를 다시 확인하세요."));
    },
  });
  // The browser may finish opening after the blocking tab closes. Close that late connection.
  void opening.then((database) => { if (blocked) database.close(); }).catch(() => undefined);
  return Promise.race([opening, unavailable]);
}

function requireOwner(userId: string) {
  if (!userId) throw new Error("오프라인 저장에는 계정이 필요합니다.");
}

export async function queueInboxTask(userId: string, title: string, id = crypto.randomUUID()) {
  requireOwner(userId);
  const db = await getOfflineDb();
  const item: OfflineInboxTask = {
    id, userId, type: "task", createdAt: new Date().toISOString(),
    payload: { title, status: "inbox", clientRequestId: id }, attempts: 0, state: "queued",
  };
  try { await db.add(STORE, item); } finally { db.close(); }
  publishQueueChange({ type: "write", userId });
  return item;
}

export async function listOfflineTasks(userId: string): Promise<OfflineInboxTask[]> {
  requireOwner(userId);
  const db = await getOfflineDb();
  try {
    const items = await db.getAll(STORE) as OfflineInboxTask[];
    return items.filter((item) => item.type === "task" && item.userId === userId)
      .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  } finally { db.close(); }
}

export async function listLegacyOfflineTasks(): Promise<LegacyOfflineTask[]> {
  const db = await getOfflineDb();
  try { return (await db.getAll(LEGACY_STORE) as LegacyOfflineTask[]).filter((item) => item.type === "task"); }
  finally { db.close(); }
}

export async function adoptLegacyOfflineTask(userId: string, legacyId: string) {
  requireOwner(userId);
  const db = await getOfflineDb();
  try {
    const tx = db.transaction([LEGACY_STORE, STORE], "readwrite");
    const legacy = await tx.objectStore(LEGACY_STORE).get(legacyId) as LegacyOfflineTask | undefined;
    if (legacy) {
      const id = crypto.randomUUID();
      await tx.objectStore(STORE).add({
        ...legacy, id, userId, payload: { ...legacy.payload, clientRequestId: id }, attempts: 0, state: "queued",
      } satisfies OfflineInboxTask);
      await tx.objectStore(LEGACY_STORE).delete(legacyId);
    }
    await tx.done;
  } finally { db.close(); }
  publishQueueChange({ type: "write", userId, legacy: true });
}

export async function discardLegacyOfflineTask(id: string) {
  const db = await getOfflineDb();
  try { await db.delete(LEGACY_STORE, id); } finally { db.close(); }
  publishQueueChange({ type: "write", legacy: true });
}

export async function discardOfflineTask(userId: string, id: string) {
  requireOwner(userId);
  const db = await getOfflineDb();
  try { await db.delete(STORE, [userId, id]); } finally { db.close(); }
  publishQueueChange({ type: "write", userId });
}

export async function retryOfflineTask(userId: string, id?: string) {
  requireOwner(userId);
  const db = await getOfflineDb();
  try {
    const tx = db.transaction(STORE, "readwrite");
    const items = await tx.store.getAll() as OfflineInboxTask[];
    for (const item of items) {
      if (item.userId === userId && (!id || item.id === id)) {
        await tx.store.put({ ...item, attempts: 0, state: "queued", lastError: undefined, nextAttemptAt: undefined });
      }
    }
    await tx.done;
  } finally { db.close(); }
  publishQueueChange({ type: "write", userId });
}

/** Abort requests before the session changes; unresolved rows stay attached to their owner. */
export function cancelOfflineSync(userId: string) { controllers.get(userId)?.abort(); }

export function flushOfflineTasks(userId: string) {
  requireOwner(userId);
  const existing = activeFlushes.get(userId);
  if (existing) return existing;
  const controller = new AbortController();
  controllers.set(userId, controller);
  const run = () => runOfflineTaskFlush(userId, controller.signal);
  const promise = (async () => {
    if (typeof navigator !== "undefined" && navigator.locks) {
      return await navigator.locks.request(`life-os-outbox:${userId}`, { signal: controller.signal }, run);
    }
    return run();
  })().catch((error: unknown) => {
    if (controller.signal.aborted) return { synced: [], sessionExpired: false };
    throw error;
  }).finally(() => { activeFlushes.delete(userId); controllers.delete(userId); });
  activeFlushes.set(userId, promise);
  return promise;
}

async function runOfflineTaskFlush(userId: string, signal: AbortSignal) {
  const items = await listOfflineTasks(userId);
  const db = await getOfflineDb();
  const synced: SyncedOfflineTask[] = [];
  let changed = false;
  let sessionExpiredAt: number | undefined;
  try {
    for (const item of items) {
      if (signal.aborted) break;
      const attemptedAt = Date.now();
      if (item.state === "failed" || (item.nextAttemptAt ?? 0) > attemptedAt) continue;
      try {
        const response = await fetch("/api/v1/tasks", {
          method: "POST", headers: { "content-type": "application/json", "x-life-os-user-id": userId },
          credentials: "include", body: JSON.stringify(item.payload), signal,
        });
        if (!response.ok) {
          const message = await responseError(response);
          changed = await recordFailure(item, message, response.status >= 500 || [408, 429].includes(response.status)) || changed;
          // An expired/changed account must not replay any more work in this batch.
          if (response.status === 401 || response.status === 403) {
            sessionExpiredAt = attemptedAt;
            break;
          }
          continue;
        }
        const payload = await response.json() as { task?: { id?: unknown; title?: unknown } };
        if (typeof payload.task?.id !== "string" || typeof payload.task.title !== "string") {
          changed = await recordFailure(item, "서버 저장 결과를 확인하지 못했습니다. 같은 요청으로 다시 확인합니다.", true) || changed;
          continue;
        }
        await db.delete(STORE, [userId, item.id]);
        changed = true;
        synced.push({ queueId: item.id, task: { id: payload.task.id, title: payload.task.title } });
      } catch {
        if (signal.aborted) break;
        changed = await recordFailure(item, "연결을 확인하지 못했습니다.", true) || changed;
      }
    }
  } finally {
    db.close();
    if (changed || sessionExpiredAt !== undefined) {
      publishQueueChange({ type: "flush", userId, saved: synced.length > 0, sessionExpiredAt });
    }
  }
  return { synced, sessionExpired: sessionExpiredAt !== undefined };
}

async function recordFailure(item: OfflineInboxTask, lastError: string, retryable: boolean) {
  const db = await getOfflineDb();
  try {
    const tx = db.transaction(STORE, "readwrite");
    // Do not resurrect a row that the user discarded while its request was in flight.
    const current = await tx.store.get([item.userId, item.id]);
    if (current) {
      const attempts = item.attempts + 1;
      const state = retryable && attempts < MAX_AUTOMATIC_ATTEMPTS ? "queued" : "failed";
      await tx.store.put({ ...item, attempts, lastError, state,
        nextAttemptAt: state === "queued" ? Date.now() + Math.min(300_000, 2_000 * 2 ** (attempts - 1)) : undefined,
      });
    }
    await tx.done;
    return Boolean(current);
  } finally { db.close(); }
}

async function responseError(response: Response) {
  if (response.status === 401 || response.status === 403) return "원래 계정으로 로그인한 뒤 다시 시도하세요.";
  try {
    const body = await response.json() as { message?: unknown };
    if (typeof body.message === "string") return body.message;
  } catch { /* Keep an actionable fallback for non-JSON failures. */ }
  return `작업 저장 실패 (${response.status})`;
}
