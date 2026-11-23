"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import {
  adoptLegacyOfflineTask, cancelOfflineSync, discardLegacyOfflineTask, discardOfflineTask,
  flushOfflineTasks, listLegacyOfflineTasks, listOfflineTasks, queueInboxTask, retryOfflineTask,
  subscribeOfflineQueue, type LegacyOfflineTask, type OfflineInboxTask,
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
const MAX_TIMEOUT_MS = 2 ** 31 - 1;
const INITIAL_STORAGE_RETRY_MS = 2_000;
const MAX_STORAGE_RETRY_MS = 60_000;
type SyncSession = {
  settle: () => Promise<OfflineInboxTask[] | undefined>;
  retry: () => Promise<OfflineInboxTask[] | undefined>;
  stop: () => void;
};

export function InboxSyncProvider({ userId, children }: { userId: string; children: React.ReactNode }) {
  // Account changes remount all transient state; durable rows remain scoped in IndexedDB.
  return <InboxSyncSession key={userId} userId={userId}>{children}</InboxSyncSession>;
}

function InboxSyncSession({ userId, children }: { userId: string; children: React.ReactNode }) {
  const { refresh } = useRouter();
  const [pendingTasks, setPendingTasks] = useState<PendingInboxTask[]>([]);
  const [legacyTasks, setLegacyTasks] = useState<LegacyOfflineTask[]>([]);
  const [storageError, setStorageError] = useState<string | null>(null);
  const session = useRef<SyncSession | null>(null);

  useEffect(() => {
    let stopped = false;
    let sessionExpired = false;
    let latestRecovery: { startedAt: number } | undefined;
    let refreshNeeded = false;
    let timer: number | undefined;
    let storageRetryDelay = INITIAL_STORAGE_RETRY_MS;
    let running: Promise<OfflineInboxTask[] | undefined> | undefined;
    let requested = false;

    async function loadQueue() {
      const [queued, legacy] = await Promise.all([listOfflineTasks(userId), listLegacyOfflineTasks()]);
      if (stopped) return queued;
      setLegacyTasks((current) => sameTasks(current, legacy, sameLegacyTask) ? current : legacy);
      setPendingTasks((current) => {
        const queueIds = new Set(queued.map((item) => item.id));
        const next = [
          ...queued.map(toPendingTask),
          ...current.filter((task) => task.state === "refreshing" && !queueIds.has(task.clientId)),
        ];
        return sameTasks(current, next, samePendingTask) ? current : next;
      });
      return queued;
    }

    async function reconcileQueue() {
      const queued = await loadQueue();
      const now = Date.now();
      const retryDue = nextRetryAt(queued) <= now;
      if (stopped || sessionExpired || !navigator.onLine || !retryDue) return queued;

      setPendingTasks((current) => current.map((task) => task.state === "queued" && (task.nextAttemptAt ?? 0) <= now
        ? { ...task, state: "syncing" } : task));
      const recoveryAtStart = latestRecovery;
      const result = await flushOfflineTasks(userId);
      if (stopped) return queued;
      sessionExpired ||= result.sessionExpired && recoveryAtStart === latestRecovery;
      if (result.synced.length) {
        refreshNeeded = true;
        const byId = new Map(result.synced.map((item) => [item.queueId, item.task]));
        setPendingTasks((current) => current.map((task) => {
          const saved = byId.get(task.clientId);
          return saved ? { ...task, title: saved.title, state: "refreshing", serverId: saved.id } : task;
        }));
      }
      return loadQueue();
    }

    function handleStorageFailure(error: unknown): never {
      if (!stopped) {
        setStorageError(error instanceof Error ? error.message : "기기 저장소를 읽지 못했습니다. 저장소 접근을 허용한 뒤 다시 시도하세요.");
        if (navigator.onLine) {
          // A failed read leaves the queue unknown and can consume its only wakeup.
          timer = window.setTimeout(safelySynchronize, storageRetryDelay);
          storageRetryDelay = Math.min(storageRetryDelay * 2, MAX_STORAGE_RETRY_MS);
        }
      }
      throw error;
    }

    function requestSync() {
      if (stopped) return Promise.resolve(undefined);
      requested = true;
      window.clearTimeout(timer);
      if (running) return running;
      running = (async () => {
        let queued: OfflineInboxTask[] = [];
        try {
          while (requested && !stopped) {
            requested = false;
            queued = await reconcileQueue().catch(handleStorageFailure);
          }
          if (stopped) return;
          setStorageError(null);
          storageRetryDelay = INITIAL_STORAGE_RETRY_MS;
          if (navigator.onLine) {
            if (refreshNeeded && document.visibilityState === "visible") {
              refreshNeeded = false;
              refresh();
            }
            // Reload and reconnect obey the same persisted deadline.
            const retryAt = nextRetryAt(queued);
            if (!sessionExpired && retryAt !== Infinity) {
              const delay = Math.min(MAX_TIMEOUT_MS, Math.max(0, retryAt - Date.now()));
              timer = window.setTimeout(safelySynchronize, delay);
            }
          }
          return queued;
        } finally {
          running = undefined;
        }
      })();
      return running;
    }

    function safelySynchronize() {
      void requestSync().catch(() => { /* The storage error is shown by the provider. */ });
    }

    function handleOffline() {
      window.clearTimeout(timer);
      cancelOfflineSync(userId);
    }

    function handleVisibility() {
      if (document.visibilityState === "visible") safelySynchronize();
    }

    const unsubscribe = subscribeOfflineQueue(userId, (change, remote) => {
      if (change.type === "flush") {
        if (!remote) return;
        if (change.sessionExpiredAt !== undefined) {
          // A delayed denial from another tab can predate a deliberate recovery here.
          if (!latestRecovery || change.sessionExpiredAt >= latestRecovery.startedAt) {
            sessionExpired = true;
            cancelOfflineSync(userId);
          }
        } else if (change.saved) {
          sessionExpired = false;
        }
        refreshNeeded ||= change.saved;
      }
      safelySynchronize();
    });
    function stop() {
      if (stopped) return;
      stopped = true;
      session.current = null;
      handleOffline();
      unsubscribe();
      window.removeEventListener("online", safelySynchronize);
      window.removeEventListener("offline", handleOffline);
      document.removeEventListener("visibilitychange", handleVisibility);
    }

    session.current = {
      settle: () => running ?? requestSync(),
      retry: () => {
        latestRecovery = { startedAt: Date.now() };
        if (!sessionExpired && running) return running;
        sessionExpired = false;
        return requestSync();
      },
      stop,
    };
    safelySynchronize();
    window.addEventListener("online", safelySynchronize);
    window.addEventListener("offline", handleOffline);
    document.addEventListener("visibilitychange", handleVisibility);
    return stop;
  }, [refresh, userId]);

  const captureTask = useCallback(async (rawTitle: string): Promise<InboxCaptureResult> => {
    const title = rawTitle.trim();
    if (!title || title.length > 240) throw new Error("작업 제목은 1~240자로 입력하세요.");
    const currentSession = session.current;
    if (!currentSession) throw new Error("계정을 다시 확인한 뒤 추가하세요.");
    let item: OfflineInboxTask;
    try { item = await queueInboxTask(userId, title); }
    catch { throw new Error("기기 저장소에 작업을 저장하지 못했습니다. 입력한 제목을 보존해 주세요."); }
    const queued = await currentSession.retry();
    if (!queued) return { outcome: "queued" };
    const remaining = queued.find((row) => row.id === item.id);
    if (!remaining) return { outcome: "synced" };
    return { outcome: remaining.state === "failed" ? "failed" : "queued", message: remaining.lastError };
  }, [userId]);

  const acknowledgeTasks = useCallback((serverIds: string[]) => {
    const ids = new Set(serverIds);
    setPendingTasks((current) => {
      const next = current.filter((task) => !task.serverId || !ids.has(task.serverId));
      return next.length === current.length ? current : next;
    });
  }, []);
  const retryTask = useCallback(async (id: string) => { await retryOfflineTask(userId, id); await session.current?.retry(); }, [userId]);
  const retryAll = useCallback(async () => { await retryOfflineTask(userId); await session.current?.retry(); }, [userId]);
  const discardTask = useCallback(async (id: string) => { await discardOfflineTask(userId, id); await session.current?.settle(); }, [userId]);
  const adoptLegacyTask = useCallback(async (id: string) => {
    await adoptLegacyOfflineTask(userId, id);
    await session.current?.retry();
  }, [userId]);
  const discardLegacyTask = useCallback(async (id: string) => { await discardLegacyOfflineTask(id); await session.current?.settle(); }, []);
  const pauseSync = useCallback(() => { session.current?.stop(); }, []);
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

function nextRetryAt(tasks: OfflineInboxTask[]) {
  return tasks.reduce((next, task) => task.state === "queued" ? Math.min(next, task.nextAttemptAt ?? 0) : next, Infinity);
}

function sameTasks<T>(left: T[], right: T[], compare: (a: T, b: T) => boolean) {
  return left.length === right.length && left.every((task, index) => compare(task, right[index]));
}

function sameLegacyTask(left: LegacyOfflineTask, right: LegacyOfflineTask) {
  return left.id === right.id && left.createdAt === right.createdAt && left.payload.title === right.payload.title;
}

function samePendingTask(left: PendingInboxTask, right: PendingInboxTask) {
  return left.clientId === right.clientId && left.title === right.title && left.createdAt === right.createdAt
    && left.state === right.state && left.serverId === right.serverId && left.attempts === right.attempts
    && left.lastError === right.lastError && left.nextAttemptAt === right.nextAttemptAt;
}
