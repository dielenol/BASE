import { afterEach, describe, expect, it, vi } from "vitest";
import { canonicalJson, compilePracticeCode, runPractice } from "@learning/lib/coding-tests/practice-runner";
import { getPracticeProblem } from "@learning/lib/coding-tests/practice-catalog";
import { createPracticeSandboxDocument } from "@learning/lib/coding-tests/practice-sandbox";

const problem = getPracticeProblem("coding-problem-closest-temperature")!;
afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ""; });

describe("browser coding runner", () => {
  it("transforms TypeScript types and enum without changing the callable contract", async () => {
    const compiled = await compilePracticeCode("enum Direction { Left, Right }; function value(input: number): number { return input + Direction.Right; }", "typescript");
    expect(new Function(`${compiled}; return value(2)`)()).toBe(3);
    expect(await compilePracticeCode("const value = 1;", "javascript")).toBe("const value = 1;");
    await expect(compilePracticeCode("x".repeat(30001), "typescript")).rejects.toThrow("30,000");
    await expect(compilePracticeCode("function (", "typescript")).rejects.toThrow();
  });

  it("compares object keys independently while retaining array order", () => {
    expect(canonicalJson({ b: [1, 2], a: true })).toBe(canonicalJson({ a: true, b: [1, 2] }));
    expect(canonicalJson([1, 2])).not.toBe(canonicalJson([2, 1]));
  });

  it("keeps learner source out of the fixed HTML bootstrap", () => {
    const document = createPracticeSandboxDocument();
    expect(document).toContain("connect-src 'none'");
    expect(document).toContain("worker-src blob:");
    expect(document).not.toContain("allow-same-origin");
    expect(document.indexOf("Content-Security-Policy")).toBeLessThan(document.indexOf("<script>"));
  });

  it("cleans up on abort and ignores unrelated messages", async () => {
    const abort = new AbortController();
    const running = runPractice({ code: "function closestTemperature() { return 2; }", language: "javascript", problem, signal: abort.signal });
    await vi.waitFor(() => expect(document.querySelector("iframe")).not.toBeNull());
    const frame = document.querySelector("iframe")!;
    expect(frame.getAttribute("sandbox")).toBe("allow-scripts");
    window.dispatchEvent(new MessageEvent("message", { source: window, data: { channel: "life-os-coding", type: "done" } }));
    expect(document.querySelector("iframe")).not.toBeNull();
    abort.abort();
    expect((await running).status).toBe("cancelled");
    expect(document.querySelector("iframe")).toBeNull();
  });

  it("does not create execution resources for pre-cancelled requests or invalid source", async () => {
    const abort = new AbortController(); abort.abort();
    expect((await runPractice({ code: "x", language: "javascript", problem, signal: abort.signal })).status).toBe("cancelled");
    expect((await runPractice({ code: "", language: "javascript", problem })).status).toBe("error");
    expect(document.querySelector("iframe")).toBeNull();
  });

  it("ends an unresponsive bootstrap and releases its frame", async () => {
    vi.useFakeTimers();
    const running = runPractice({ code: "function closestTemperature() {}", language: "javascript", problem });
    await vi.advanceTimersByTimeAsync(10001);
    expect(await running).toMatchObject({ status: "error", error: expect.stringContaining("실행 공간이 응답하지") });
    expect(document.querySelector("iframe")).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });
});
