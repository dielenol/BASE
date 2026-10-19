import type { JSONValue, PracticeProblem } from "./practice-catalog";
import { createPracticeSandboxDocument } from "./practice-sandbox";

export type PracticeLanguage = "javascript" | "typescript";
export const PRACTICE_SOURCE_LIMIT = 30000;
export const PRACTICE_TIME_LIMIT_MS = 3000;
export type PracticeCaseResult = {
  id: string; label: string; status: "passed" | "failed" | "error" | "output";
  input: string; expected?: string; actual: string; error?: string; durationMs: number;
};
export type PracticeRunResult = {
  status: "completed" | "timeout" | "error" | "cancelled";
  cases: PracticeCaseResult[]; logs: string[]; durationMs: number; error?: string;
};
export type PracticeRunCase = {
  id: string; label: string; args: JSONValue[]; expected?: JSONValue; unchangedArgs?: boolean;
};
type RunOptions = {
  code: string; language: PracticeLanguage; problem: PracticeProblem;
  cases?: PracticeRunCase[]; signal?: AbortSignal;
};

/** Stable JSON comparison preserves array ordering but ignores object key order. */
export function canonicalJson(value: JSONValue): string {
  return JSON.stringify(value, (_key, item: JSONValue) => {
    if (item !== null && typeof item === "object" && !Array.isArray(item)) {
      return Object.fromEntries(Object.keys(item).sort().map((key) => [key, item[key]]));
    }
    return item;
  });
}

export async function compilePracticeCode(code: string, language: PracticeLanguage) {
  if (!code.trim()) throw new Error("풀이 코드를 작성해 주세요.");
  if (code.length > PRACTICE_SOURCE_LIMIT) throw new Error("코드는 30,000자 이내로 작성해 주세요.");
  if (language === "javascript") return code;
  const { transform } = await import("sucrase");
  return transform(code, { transforms: ["typescript"], disableESTransforms: true, keepUnusedImports: true }).code;
}

export async function runPractice(options: RunOptions): Promise<PracticeRunResult> {
  const started = performance.now();
  const results: PracticeCaseResult[] = [];
  const logs: string[] = [];
  const result = (status: PracticeRunResult["status"], error?: string): PracticeRunResult => ({ status, cases: results, logs, durationMs: Math.round(performance.now() - started), ...(error ? { error } : {}) });
  if (options.signal?.aborted) return result("cancelled");
  let code: string;
  try { code = await compilePracticeCode(options.code, options.language); }
  catch (error) { return result("error", `코드를 준비하지 못했습니다: ${String(error).slice(0, 1000)}`); }
  if (options.signal?.aborted) return result("cancelled");
  if (!/^[A-Za-z_$][\w$]*$/.test(options.problem.functionName)) return result("error", "문제의 함수 이름을 확인해 주세요.");
  const cases = options.cases ?? options.problem.cases;
  if (!cases.length || cases.length > 50 || new Set(cases.map((entry) => entry.id)).size !== cases.length) return result("error", "실행할 테스트를 확인해 주세요.");
  if (JSON.stringify(cases).length > 60000) return result("error", "테스트 입력이 너무 큽니다.");

  return new Promise((resolve) => {
    const runId = crypto.randomUUID();
    const frame = document.createElement("iframe");
    frame.hidden = true;
    frame.title = "코딩 연습 실행 공간";
    frame.setAttribute("sandbox", "allow-scripts");
    frame.setAttribute("aria-hidden", "true");
    frame.srcdoc = createPracticeSandboxDocument();
    let finished = false;
    let didStart = false;
    let timer: ReturnType<typeof setTimeout>;
    function finish(status: PracticeRunResult["status"], error?: string) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      window.removeEventListener("message", receive);
      options.signal?.removeEventListener("abort", abort);
      frame.contentWindow?.postMessage({ channel: "life-os-coding", type: "stop", runId }, "*");
      // Removing the frame discards its workers even if the bridge never started.
      frame.remove();
      resolve(result(status, error));
    }
    function abort() { finish("cancelled"); }
    function receive(event: MessageEvent) {
      if (event.source !== frame.contentWindow || !event.data || event.data.channel !== "life-os-coding") return;
      const data = event.data as Record<string, unknown>;
      if (data.type === "ready" && !didStart) {
        didStart = true;
        clearTimeout(timer);
        timer = setTimeout(() => finish("timeout", "실행 제한 시간 3초를 넘었습니다. 반복문의 종료 조건을 확인해 주세요."), PRACTICE_TIME_LIMIT_MS + 250);
        frame.contentWindow?.postMessage({ channel: "life-os-coding", type: "start", runId, request: { code, functionName: options.problem.functionName, cases: cases.map(({ id, args }) => ({ id, args })) } }, "*");
        return;
      }
      if (!didStart || data.runId !== runId) return;
      if (data.type === "log" && typeof data.message === "string" && logs.length < 30) logs.push(data.message.slice(0, 1000));
      if (data.type === "case") {
        const test = cases[results.length];
        if (!test || data.id !== test.id || typeof data.actual !== "string" || data.actual.length > 30000 || typeof data.durationMs !== "number" || !Number.isFinite(data.durationMs) || (data.error !== undefined && typeof data.error !== "string")) {
          finish("error", "실행 결과의 형식이 올바르지 않습니다."); return;
        }
        const expected = test.expected === undefined ? undefined : canonicalJson(test.expected);
        const mutationError = test.unchangedArgs && data.mutated !== false ? "원본 입력을 변경했습니다. 이 문제는 원본을 보존해야 합니다." : undefined;
        const error = typeof data.error === "string" ? data.error.slice(0, 1000) : mutationError;
        results.push({ id: test.id, label: test.label, input: JSON.stringify(test.args), ...(expected !== undefined ? { expected } : {}), actual: data.actual, durationMs: Math.max(0, Math.round(data.durationMs)), ...(error ? { error } : {}), status: error ? "error" : expected === undefined ? "output" : data.actual === expected ? "passed" : "failed" });
      }
      if (data.type === "done") {
        if (results.length !== cases.length) finish("error", "모든 테스트의 실행 결과를 받지 못했습니다.");
        else finish("completed");
      }
      if (data.type === "error") finish("error", typeof data.error === "string" ? data.error.slice(0, 1000) : "실행 오류가 발생했습니다.");
      if (data.type === "timeout") finish("timeout", "실행 제한 시간 3초를 넘었습니다. 반복문의 종료 조건을 확인해 주세요.");
    }
    window.addEventListener("message", receive);
    options.signal?.addEventListener("abort", abort, { once: true });
    timer = setTimeout(() => finish("error", "실행 공간이 응답하지 않습니다. 브라우저 설정을 확인하고 다시 시도해 주세요."), 10000);
    document.body.append(frame);
    if (options.signal?.aborted) abort();
  });
}
