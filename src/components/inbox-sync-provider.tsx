"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  flushOfflineTasks,
  listOfflineTasks,
  type OfflineInboxTask,
  queueInboxTask,
  type SyncedOfflineTask,
} from "@/lib/offline-queue";

export type PendingInboxTask = {
  clientId: string;
  title: string;
  createdAt: string;
  state: "saving" | "queued" | "syncing" | "refreshing";
  serverId?: string;
};

type InboxCaptureResult = {
  outcome: "synced" | "queued";
};

type InboxSyncContextValue = {
  pendingTasks: PendingInboxTask[];
  captureTask: (title: string) => Promise<InboxCaptureResult>;
  acknowledgeTasks: (serverIds: string[]) => void;
};

const InboxSyncContext = createContext<InboxSyncContextValue | null>(null);

export function InboxSyncProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [pendingTasks, setPendingTasks] = useState<PendingInboxTask[]>([]);

  const synchronizeOfflineTasks = useCallback(async () => {
    const queuedTasks = await listOfflineTasks();
    if (queuedTasks.length === 0) return;

    const canSync = navigator.onLine;
    setPendingTasks((current) => mergeQueuedTasks(current, queuedTasks, canSync));
    if (!canSync) return;

    const syncedTasks = await flushOfflineTasks();
    const remainingTasks = await listOfflineTasks();
    setPendingTasks((current) => applyFlushResult(current, syncedTasks, remainingTasks));
    if (syncedTasks.length > 0) router.refresh();
  }, [router]);

  useEffect(() => {
    const synchronize = () => {
      void synchronizeOfflineTasks().catch(() => undefined);
    };

    synchronize();
    window.addEventListener("online", synchronize);
    return () => window.removeEventListener("online", synchronize);
  }, [synchronizeOfflineTasks]);

  const captureTask = useCallback(async (rawTitle: string) => {
    const title = rawTitle.trim();
    const clientId = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    setPendingTasks((current) => [
      { clientId, title, createdAt, state: "saving" },
      ...current,
    ]);

    try {
      const response = await fetch("/api/v1/tasks", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title, status: "inbox" }),
      });

      if (response.ok) {
        const payload = await response.json() as {
          task?: { id?: unknown; title?: unknown };
        };
        if (typeof payload.task?.id !== "string" || typeof payload.task.title !== "string") {
          setPendingTasks((current) => current.filter((task) => task.clientId !== clientId));
          router.refresh();
          throw new InboxCaptureError("서버 응답을 확인하지 못했습니다. 인박스를 새로고침해 주세요.");
        }

        setPendingTasks((current) => current.map((task) =>
          task.clientId === clientId
            ? { ...task, state: "refreshing", serverId: payload.task!.id as string }
            : task,
        ));
        router.refresh();
        return { outcome: "synced" } satisfies InboxCaptureResult;
      }

      if (!isRetryableStatus(response.status)) {
        setPendingTasks((current) => current.filter((task) => task.clientId !== clientId));
        throw new InboxCaptureError(await getCaptureErrorMessage(response));
      }
    } catch (error) {
      if (error instanceof InboxCaptureError) throw error;

      try {
        await queueInboxTask(title, clientId);
      } catch {
        setPendingTasks((current) => current.filter((task) => task.clientId !== clientId));
        throw new InboxCaptureError("인박스와 오프라인 저장소에 모두 저장하지 못했습니다.");
      }

      setPendingTasks((current) => current.map((task) =>
        task.clientId === clientId ? { ...task, state: "queued" } : task,
      ));
      return { outcome: "queued" } satisfies InboxCaptureResult;
    }

    try {
      await queueInboxTask(title, clientId);
    } catch {
      setPendingTasks((current) => current.filter((task) => task.clientId !== clientId));
      throw new InboxCaptureError("인박스와 오프라인 저장소에 모두 저장하지 못했습니다.");
    }
    setPendingTasks((current) => current.map((task) =>
      task.clientId === clientId ? { ...task, state: "queued" } : task,
    ));
    return { outcome: "queued" } satisfies InboxCaptureResult;
  }, [router]);

  const acknowledgeTasks = useCallback((serverIds: string[]) => {
    if (serverIds.length === 0) return;
    const ids = new Set(serverIds);
    setPendingTasks((current) => {
      const next = current.filter((task) => !task.serverId || !ids.has(task.serverId));
      return next.length === current.length ? current : next;
    });
  }, []);

  const value = useMemo<InboxSyncContextValue>(() => ({
    pendingTasks,
    captureTask,
    acknowledgeTasks,
  }), [acknowledgeTasks, captureTask, pendingTasks]);

  return <InboxSyncContext.Provider value={value}>{children}</InboxSyncContext.Provider>;
}

export function useInboxSync() {
  const context = useContext(InboxSyncContext);
  if (!context) throw new Error("useInboxSync must be used inside InboxSyncProvider.");
  return context;
}

class InboxCaptureError extends Error {}

function isRetryableStatus(status: number) {
  return status >= 500 || status === 408 || status === 429;
}

async function getCaptureErrorMessage(response: Response) {
  if (response.status === 401) return "로그인 세션을 다시 확인하세요.";
  try {
    const payload = await response.json() as { message?: unknown };
    if (typeof payload.message === "string") return payload.message;
  } catch {
    // Use the generic message below when the error body is not JSON.
  }
  return "빠른 추가에 실패했습니다.";
}

function mergeQueuedTasks(
  current: PendingInboxTask[],
  queuedTasks: OfflineInboxTask[],
  syncing: boolean,
) {
  const queuedById = new Map(queuedTasks.map((task) => [task.id, task]));
  const currentIds = new Set(current.map((task) => task.clientId));
  const added = queuedTasks
    .filter((task) => !currentIds.has(task.id))
    .map((task): PendingInboxTask => ({
      clientId: task.id,
      title: task.payload.title,
      createdAt: task.createdAt,
      state: syncing ? "syncing" : "queued",
    }));

  return [
    ...added,
    ...current.map((task) => queuedById.has(task.clientId)
      ? { ...task, state: syncing ? "syncing" as const : "queued" as const }
      : task),
  ];
}

function applyFlushResult(
  current: PendingInboxTask[],
  syncedTasks: SyncedOfflineTask[],
  remainingTasks: OfflineInboxTask[],
) {
  const syncedById = new Map(syncedTasks.map((task) => [task.queueId, task]));
  const remainingById = new Map(remainingTasks.map((task) => [task.id, task]));
  const currentIds = new Set(current.map((task) => task.clientId));
  const updated = current.map((task): PendingInboxTask => {
    const synced = syncedById.get(task.clientId);
    if (synced) {
      return { ...task, title: synced.task.title, state: "refreshing", serverId: synced.task.id };
    }
    if (remainingById.has(task.clientId)) return { ...task, state: "queued" };
    return task;
  });

  for (const task of syncedTasks) {
    if (currentIds.has(task.queueId)) continue;
    updated.push({
      clientId: task.queueId,
      title: task.task.title,
      createdAt: new Date().toISOString(),
      state: "refreshing",
      serverId: task.task.id,
    });
  }
  for (const task of remainingTasks) {
    if (currentIds.has(task.id)) continue;
    updated.push({
      clientId: task.id,
      title: task.payload.title,
      createdAt: task.createdAt,
      state: "queued",
    });
  }
  return updated;
}
