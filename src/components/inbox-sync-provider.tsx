"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import {
  adoptLegacyOfflineTask, cancelOfflineSync, discardLegacyOfflineTask, discardOfflineTask,
  flushOfflineTasks, listLegacyOfflineTasks, listOfflineTasks, queueInboxTask, retryOfflineTask,
  type LegacyOfflineTask, type OfflineInboxTask,
} from "@/lib/offline-queue";

export type PendingInboxTask = {
  clientId: string;
  title: string;
  createdAt: string;
  state: "saving" | "queued" | "syncing" | "refreshing" | "failed";
  serverId?: string;
  attempts?: number;
  lastError?: string;
  nextAttemptAt?: number;
};
type InboxCaptureResult = { outcome: "synced" | "queued" | "failed"; message?: string };
type InboxSyncContextValue = {
  pendingTasks: PendingInboxTask[];
  pendingCount: number;
  legacyTasks: LegacyOfflineTask[];
  storageError: string | null;
  captureTask: (title: string) => Promise<InboxCaptureResult>;
  acknowledgeTasks: (serverIds: string[]) => void;
  retryTask: (id: string) => Promise<void>;
  retryAll: () => Promise<void>;
  discardTask: (id: string) => Promise<void>;
  adoptLegacyTask: (id: string) => Promise<void>;
  discardLegacyTask: (id: string) => Promise<void>;
  pauseSync: () => void;
};
const InboxSyncContext = createContext<InboxSyncContextValue | null>(null);

export function InboxSyncProvider({ userId, children }: { userId: string; children: React.ReactNode }) {
  // Account changes remount all transient state; durable rows remain scoped in IndexedDB.
  return <InboxSyncSession key={userId} userId={userId}>{children}</InboxSyncSession>;
}

function InboxSyncSession({ userId, children }: { userId: string; children: React.ReactNode }) {
  const router = useRouter();
  const [pendingTasks, setPendingTasks] = useState<PendingInboxTask[]>([]);
  const [legacyTasks, setLegacyTasks] = useState<LegacyOfflineTask[]>([]);
  const [storageError, setStorageError] = useState<string | null>(null);
  const paused = useRef(false);

  const loadQueue = useCallback(async () => {
    const [queued, legacy] = await Promise.all([listOfflineTasks(userId), listLegacyOfflineTasks()]);
    if (paused.current) return queued;
    setLegacyTasks(legacy);
    setPendingTasks((current) => [
      ...queued.map(toPendingTask),
      ...current.filter((task) => task.state === "refreshing" && !queued.some((item) => item.id === task.clientId)),
    ]);
    setStorageError(null);
    return queued;
  }, [userId]);

  const synchronize = useCallback(async () => {
    if (paused.current) return;
    const queued = await loadQueue();
    if (paused.current || !navigator.onLine || queued.length === 0) return;
    setPendingTasks((current) => current.map((task) => task.state === "queued" && (task.nextAttemptAt ?? 0) <= Date.now()
      ? { ...task, state: "syncing" } : task));
    const synced = await flushOfflineTasks(userId);
    if (paused.current) return;
    setPendingTasks((current) => {
      const byId = new Map(synced.map((item) => [item.queueId, item]));
      return current.map((task) => {
        const saved = byId.get(task.clientId);
        return saved ? { ...task, title: saved.task.title, state: "refreshing", serverId: saved.task.id } : task;
      });
    });
    await loadQueue();
    if (synced.length) router.refresh();
  }, [loadQueue, router, userId]);

  const safelySynchronize = useCallback(() => {
    void synchronize().catch((error: unknown) => {
      if (!paused.current) setStorageError(error instanceof Error ? error.message : "기기 저장소를 읽지 못했습니다. 저장소 접근을 허용한 뒤 다시 시도하세요.");
    });
  }, [synchronize]);

  useEffect(() => {
    paused.current = false;
    safelySynchronize();
    window.addEventListener("online", safelySynchronize);
    // Backoff eligibility is persisted, so reload and reconnect obey the same retry window.
    const timer = window.setInterval(safelySynchronize, 2_000);
    return () => { paused.current = true; cancelOfflineSync(userId); window.clearInterval(timer); window.removeEventListener("online", safelySynchronize); };
  }, [safelySynchronize, userId]);

  const captureTask = useCallback(async (rawTitle: string): Promise<InboxCaptureResult> => {
    const title = rawTitle.trim();
    if (!title || title.length > 240) throw new Error("작업 제목은 1~240자로 입력하세요.");
    if (paused.current) throw new Error("계정을 다시 확인한 뒤 추가하세요.");
    let item: OfflineInboxTask;
    try { item = await queueInboxTask(userId, title); }
    catch { throw new Error("기기 저장소에 작업을 저장하지 못했습니다. 입력한 제목을 보존해 주세요."); }
    await loadQueue();
    if (!navigator.onLine) return { outcome: "queued" };
    await synchronize();
    const remaining = (await listOfflineTasks(userId)).find((row) => row.id === item.id);
    if (!remaining) return { outcome: "synced" };
    return { outcome: remaining.state === "failed" ? "failed" : "queued", message: remaining.lastError };
  }, [loadQueue, synchronize, userId]);

  const acknowledgeTasks = useCallback((serverIds: string[]) => {
    const ids = new Set(serverIds);
    setPendingTasks((current) => {
      const next = current.filter((task) => !task.serverId || !ids.has(task.serverId));
      return next.length === current.length ? current : next;
    });
  }, []);
  const retryTask = useCallback(async (id: string) => { await retryOfflineTask(userId, id); await synchronize(); }, [synchronize, userId]);
  const retryAll = useCallback(async () => { await retryOfflineTask(userId); await synchronize(); }, [synchronize, userId]);
  const discardTask = useCallback(async (id: string) => { await discardOfflineTask(userId, id); await loadQueue(); }, [loadQueue, userId]);
  const adoptLegacyTask = useCallback(async (id: string) => { await adoptLegacyOfflineTask(userId, id); await synchronize(); }, [synchronize, userId]);
  const discardLegacyTask = useCallback(async (id: string) => { await discardLegacyOfflineTask(id); await loadQueue(); }, [loadQueue]);
  const pauseSync = useCallback(() => { paused.current = true; cancelOfflineSync(userId); }, [userId]);
  const value = useMemo<InboxSyncContextValue>(() => ({
    pendingTasks, pendingCount: pendingTasks.filter((task) => !task.serverId).length, legacyTasks, storageError,
    captureTask, acknowledgeTasks, retryTask, retryAll, discardTask, adoptLegacyTask, discardLegacyTask, pauseSync,
  }), [pendingTasks, legacyTasks, storageError, captureTask, acknowledgeTasks, retryTask, retryAll, discardTask, adoptLegacyTask, discardLegacyTask, pauseSync]);
  return <InboxSyncContext.Provider value={value}>{children}</InboxSyncContext.Provider>;
}

export function useInboxSync() {
  const context = useContext(InboxSyncContext);
  if (!context) throw new Error("useInboxSync must be used inside InboxSyncProvider.");
  return context;
}
function toPendingTask(task: OfflineInboxTask): PendingInboxTask {
  return { clientId: task.id, title: task.payload.title, createdAt: task.createdAt, state: task.state,
    attempts: task.attempts, lastError: task.lastError, nextAttemptAt: task.nextAttemptAt };
}
