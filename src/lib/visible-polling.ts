const POLL_DELAYS_MS = [2_000, 5_000, 10_000, 30_000] as const;

/** Visible-only reads with a wall-clock deadline, including time spent hidden. */
export function startVisiblePolling({
  poll,
  onExpire,
  maxElapsedMs = 120_000,
}: {
  poll: (signal: AbortSignal) => Promise<void>;
  onExpire: () => void;
  maxElapsedMs?: number;
}) {
  const deadline = Date.now() + maxElapsedMs;
  let stopped = false;
  let attempt = 0;
  let nextAt = Date.now() + POLL_DELAYS_MS[0];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let controller: AbortController | undefined;

  function stop() {
    stopped = true;
    clearTimeout(timer);
    clearTimeout(expiryTimer);
    controller?.abort();
    document.removeEventListener("visibilitychange", visibilityChanged);
  }

  function expire() {
    if (stopped) return;
    stop();
    onExpire();
  }

  function schedule() {
    clearTimeout(timer);
    if (stopped) return;
    if (Date.now() >= deadline) { expire(); return; }
    if (document.visibilityState !== "visible" || controller) return;
    timer = setTimeout(() => void read(), Math.max(0, nextAt - Date.now()));
  }

  async function read() {
    if (stopped || Date.now() >= deadline) { if (!stopped) expire(); return; }
    if (document.visibilityState !== "visible" || controller) return;
    const request = new AbortController();
    controller = request;
    attempt++;
    nextAt = Date.now() + POLL_DELAYS_MS[Math.min(attempt, POLL_DELAYS_MS.length - 1)];
    try { await poll(request.signal); }
    // Errors consume the same backoff budget as successful reads.
    catch { /* Callers render request errors when appropriate. */ }
    finally {
      if (controller === request) { controller = undefined; schedule(); }
    }
  }

  function visibilityChanged() {
    if (document.visibilityState !== "visible") {
      clearTimeout(timer);
      controller?.abort();
      controller = undefined;
    } else schedule();
  }

  const expiryTimer = setTimeout(expire, maxElapsedMs);
  document.addEventListener("visibilitychange", visibilityChanged);
  schedule();
  return stop;
}
