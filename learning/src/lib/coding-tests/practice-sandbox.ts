/** Fixed bootstrap only: learner source is delivered by message, never as HTML. */
function workerBootstrap() {
  const host = globalThis as unknown as {
    onmessage: ((event: MessageEvent) => void) | null;
    postMessage: (message: string) => void;
  };
  const send = host.postMessage.bind(host);
  // CSP is the network boundary; removing these capabilities also prevents
  // accidental extra workers and application-independent persistent storage.
  for (const name of ["Worker", "SharedWorker", "BroadcastChannel", "indexedDB", "caches", "importScripts"]) {
    Object.defineProperty(globalThis, name, { value: undefined, writable: false, configurable: false });
  }
  function format(value: unknown): string {
    let nodes = 0;
    const seen = new WeakSet<object>();
    function normalize(item: unknown, depth: number): unknown {
      if (++nodes > 5000 || depth > 25) throw new Error("반환값이 너무 큽니다. 작은 입력으로 확인해 주세요.");
      if (item === null || typeof item === "boolean") return item;
      if (typeof item === "string") {
        if (item.length > 10000) throw new Error("반환 문자열이 너무 깁니다.");
        return item;
      }
      if (typeof item === "number" && Number.isFinite(item)) return item;
      if (typeof item !== "object") throw new Error(`JSON으로 표시할 수 없는 반환값입니다: ${String(item).slice(0, 100)}`);
      if (seen.has(item)) throw new Error("반환값에 순환 참조가 있습니다.");
      seen.add(item);
      let result: unknown;
      if (Array.isArray(item)) {
        if (item.length > 5000) throw new Error("반환 배열이 너무 큽니다.");
        result = Array.from(item, (entry) => normalize(entry, depth + 1));
      } else {
        const prototype = Object.getPrototypeOf(item);
        if (prototype !== Object.prototype && prototype !== null) throw new Error("일반 객체 또는 배열을 반환해 주세요.");
        const keys = Object.keys(item).sort();
        if (keys.length > 1000) throw new Error("반환 객체가 너무 큽니다.");
        const record: Record<string, unknown> = Object.create(null);
        for (const key of keys) record[key] = normalize((item as Record<string, unknown>)[key], depth + 1);
        result = record;
      }
      seen.delete(item);
      return result;
    }
    const serialized = JSON.stringify(normalize(value, 0));
    if (serialized.length > 30000) throw new Error("반환값이 너무 큽니다.");
    return serialized;
  }
  host.onmessage = async (event: MessageEvent) => {
    host.onmessage = null;
    const { code, functionName, cases } = event.data as {
      code: string; functionName: string; cases: { id: string; args: unknown[] }[];
    };
    let logCount = 0;
    for (const level of ["log", "info", "warn", "error", "debug"] as const) {
      console[level] = (...values: unknown[]) => {
        if (logCount >= 30) return;
        logCount += 1;
        const message = values.slice(0, 5).map((value) => {
          try { return typeof value === "string" ? value.slice(0, 500) : format(value).slice(0, 500); }
          catch { return "[표시할 수 없는 값]"; }
        }).join(" ").slice(0, 1000);
        send(JSON.stringify({ type: "log", message }));
      };
    }
    try {
      // This is the only evaluation boundary. It runs in an opaque-origin worker.
      const createSolution = new Function(`"use strict";\n${code}\n;return typeof ${functionName} === 'function' ? ${functionName} : null;`);
      for (const test of cases) {
        const started = performance.now();
        try {
          const before = format(test.args);
          // Re-evaluate for each case, so top-level learner state is not reused.
          const solution = createSolution();
          if (!solution) throw new Error(`${functionName} 함수를 정의해 주세요.`);
          const value: unknown = await solution(...test.args);
          const actual = value === undefined ? "undefined" : format(value);
          send(JSON.stringify({ type: "case", id: test.id, actual, mutated: before !== format(test.args), durationMs: performance.now() - started }));
        } catch (error) {
          send(JSON.stringify({ type: "case", id: test.id, actual: "", error: String(error).slice(0, 1000), durationMs: performance.now() - started }));
        }
      }
      send(JSON.stringify({ type: "done" }));
    } catch (error) {
      send(JSON.stringify({ type: "error", error: String(error).slice(0, 1000) }));
    }
  };
}

function frameBootstrap(workerSource: string) {
  let worker: Worker | undefined;
  let blobUrl: string | undefined;
  let runId: string | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let started = false;
  let messageCount = 0;
  function cleanup() {
    worker?.terminate();
    worker = undefined;
    if (blobUrl) URL.revokeObjectURL(blobUrl);
    blobUrl = undefined;
    clearTimeout(timer);
  }
  function post(payload: Record<string, unknown>) {
    parent.postMessage({ ...payload, runId, channel: "life-os-coding" }, "*");
  }
  addEventListener("pagehide", cleanup);
  addEventListener("message", (event: MessageEvent) => {
    if (event.source !== parent || event.data?.channel !== "life-os-coding") return;
    if (event.data.type === "stop" && event.data.runId === runId) { cleanup(); return; }
    if (event.data.type !== "start" || started) return;
    started = true;
    runId = event.data.runId;
    try {
      blobUrl = URL.createObjectURL(new Blob([workerSource], { type: "text/javascript" }));
      worker = new Worker(blobUrl);
      worker.onmessage = (message: MessageEvent) => {
        if (typeof message.data !== "string" || message.data.length > 33000 || ++messageCount > 100) {
          post({ type: "error", error: "실행 결과가 허용된 크기를 넘었습니다." }); cleanup(); return;
        }
        try {
          const payload = JSON.parse(message.data) as Record<string, unknown>;
          if (!["case", "log", "done", "error"].includes(String(payload.type))) throw new Error("잘못된 실행 결과");
          post(payload);
          if (payload.type === "done" || payload.type === "error") cleanup();
        } catch { post({ type: "error", error: "실행 결과를 읽을 수 없습니다." }); cleanup(); }
      };
      worker.onerror = () => { post({ type: "error", error: "실행 중 오류가 발생했습니다. 함수와 문법을 확인해 주세요." }); cleanup(); };
      timer = setTimeout(() => { post({ type: "timeout" }); cleanup(); }, 3000);
      worker.postMessage(event.data.request);
    } catch { post({ type: "error", error: "브라우저에서 실행 공간을 만들 수 없습니다." }); cleanup(); }
  });
  parent.postMessage({ channel: "life-os-coding", type: "ready" }, "*");
}

export function createPracticeSandboxDocument() {
  const workerSource = `(${workerBootstrap.toString()})();`;
  const bridge = `(${frameBootstrap.toString()})(${JSON.stringify(workerSource)});`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; worker-src blob:; connect-src 'none'; base-uri 'none'; form-action 'none'"></head><body><script>${bridge.replace(/<\/script/gi, "<\\/script")}</script></body></html>`;
}
