import { mkdir, open, readFile, rename, unlink } from "node:fs/promises";
import { join } from "node:path";

export const WAKE_PROTOCOL = 2;
export const IDLE_POLL_MS = 60 * 60_000;
export const RECOVERY_POLL_MS = 30_000;

export interface WakeSignal {
  wake(): void;
  persist(): Promise<void>;
  epoch(): number;
  isPending(): boolean;
  clear(epoch: number): Promise<void>;
  wait(delayMs: number, shutdown: AbortSignal): Promise<void>;
}

// Notifications coalesce, but epochs distinguish a new enqueue during an in-flight claim.
export function createWakeSignal(): WakeSignal {
  let pending = false;
  let epoch = 0;
  let notify: (() => void) | undefined;
  return {
    wake() { pending = true; notify?.(); },
    async persist() { epoch += 1; },
    epoch() { return epoch; },
    isPending() { return false; },
    async clear() {},
    wait(delayMs, shutdown) {
      if (shutdown.aborted) return Promise.resolve();
      if (pending) { pending = false; return Promise.resolve(); }
      return new Promise<void>((resolve) => {
        const finish = () => {
          clearTimeout(timer);
          shutdown.removeEventListener("abort", finish);
          notify = undefined;
          resolve();
        };
        const timer = setTimeout(finish, delayMs);
        notify = () => { pending = false; finish(); };
        shutdown.addEventListener("abort", finish, { once: true });
        if (shutdown.aborted) finish();
      });
    },
  };
}

// The file contains only delivery metadata; the database remains the queue/lease authority.
export async function createDurableWakeSignal(codexHome: string): Promise<WakeSignal> {
  const directory = join(codexHome, "base-worker");
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const path = join(directory, "wake.json");
  let metadata: { protocol: number; epoch: number; pending: boolean } = { protocol: WAKE_PROTOCOL, epoch: 0, pending: false };
  try {
    const saved: unknown = JSON.parse(await readFile(path, "utf8"));
    if (!saved || typeof saved !== "object" || !("protocol" in saved) || saved.protocol !== WAKE_PROTOCOL ||
      !("epoch" in saved) || !Number.isSafeInteger(saved.epoch) || Number(saved.epoch) < 0 ||
      !("pending" in saved) || typeof saved.pending !== "boolean") throw new Error("INVALID_WAKE_METADATA");
    metadata = saved as typeof metadata;
  } catch (error) {
    if (!(error instanceof Error) || !("code" in error) || error.code !== "ENOENT") throw error;
  }
  const signal = createWakeSignal();
  let writes = Promise.resolve();
  const mutate = (operation: () => typeof metadata | undefined) => {
    const write = writes.then(async () => {
      const next = operation();
      if (!next) return;
      const temporary = `${path}.${process.pid}.tmp`;
      try {
        const file = await open(temporary, "w", 0o600);
        try { await file.writeFile(JSON.stringify(next)); await file.sync(); } finally { await file.close(); }
        await rename(temporary, path);
        const dir = await open(directory, "r");
        try { await dir.sync(); } finally { await dir.close(); }
        metadata = next;
      } finally { await unlink(temporary).catch(() => {}); }
    });
    writes = write.catch(() => {});
    return write;
  };
  return {
    ...signal,
    epoch: () => metadata.epoch,
    isPending: () => metadata.pending,
    persist: () => mutate(() => ({ protocol: WAKE_PROTOCOL, epoch: metadata.epoch + 1, pending: true })),
    clear: (epoch) => mutate(() => metadata.epoch === epoch && metadata.pending ? { ...metadata, pending: false } : undefined),
  };
}
