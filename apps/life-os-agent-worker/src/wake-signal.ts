export interface WakeSignal {
  wake(): void;
  wait(delayMs: number, shutdown: AbortSignal): Promise<void>;
}

// A wake received during a claim or execution remains pending until the next wait.
// The supervisor is the only consumer; repeated wake requests coalesce into one.
export function createWakeSignal(): WakeSignal {
  let pending = false;
  let notify: (() => void) | undefined;
  return {
    wake() { pending = true; notify?.(); },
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
