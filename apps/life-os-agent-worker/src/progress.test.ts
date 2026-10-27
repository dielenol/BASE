import { describe, expect, it } from "vitest";
import { emptyUsage, parseProgress, ProgressMeter, publicRateLimits, summaryDraft, type RuntimeProgress, type TokenUsage } from "./progress.js";

const usage = (inputTokens: number, outputTokens: number): TokenUsage => ({ inputTokens, outputTokens, cachedInputTokens: 0, reasoningOutputTokens: 0, totalTokens: inputTokens + outputTokens });
describe("public runtime measurements", () => {
  it("keeps unavailable metadata/counts null and preserves an observed zero", () => {
    const meter = new ProgressMeter();
    expect(meter.snapshot().telemetry).toMatchObject({ model: null, reasoningEffort: null, usage: emptyUsage(), rateLimits: null });
    meter.metadata({ model: "resolved-model", reasoningEffort: "high", email: "private@example.test" });
    meter.appBaseline(usage(0, 0));
    meter.appUsage(usage(0, 0));
    expect(meter.snapshot().telemetry).toMatchObject({ model: "resolved-model", reasoningEffort: "high", usage: usage(0, 0) });
    expect(JSON.stringify(meter.snapshot())).not.toContain("private");
    expect(parseProgress(meter.snapshot())).toEqual(meter.snapshot());
  });
  it("subtracts a committed fork baseline across tool-loop totals instead of summing last-response snapshots", () => {
    const meter = new ProgressMeter();
    meter.appBaseline(usage(1000, 100));
    meter.appUsage(usage(1010, 102));
    meter.appUsage(usage(1030, 107));
    meter.appUsage(usage(1030, 107));
    expect(meter.snapshot().telemetry.usage).toEqual(usage(30, 7));
    expect(meter.usageTotal()).toEqual(usage(1030, 107));
  });
  it("keeps catalog defaults separate and fences stale defaults after model or effort changes", () => {
    const meter = new ProgressMeter();
    meter.metadata({ model: "resolved-model", reasoningEffort: null });
    meter.modelDefault("resolved-model", "medium");
    expect(parseProgress(meter.snapshot()).telemetry).toMatchObject({ reasoningEffort: null, defaultReasoningEffort: "medium" });
    meter.metadata({ model: "resolved-model" });
    expect(meter.snapshot().telemetry.defaultReasoningEffort).toBe("medium");
    meter.metadata({ reasoningEffort: "high" });
    meter.modelDefault("resolved-model", "medium");
    expect(meter.snapshot().telemetry.defaultReasoningEffort).toBeUndefined();
    meter.metadata({ reasoningEffort: null });
    meter.modelDefault("resolved-model", "medium");
    meter.metadata({ model: "rerouted-model" });
    meter.modelDefault("resolved-model", "medium");
    meter.modelDefault("rerouted-model", "high");
    expect(meter.snapshot().telemetry.defaultReasoningEffort).toBeUndefined();
  });
  it("never turns missing or invalid runtime metadata into a catalog default", () => {
    const meter = new ProgressMeter();
    meter.metadata({ model: "resolved-model" });
    meter.modelDefault("resolved-model", "medium");
    expect(meter.snapshot().telemetry.defaultReasoningEffort).toBeUndefined();
    meter.metadata({ reasoningEffort: null });
    meter.modelDefault("resolved-model", "private-provider-value");
    expect(meter.snapshot().telemetry.defaultReasoningEffort).toBeUndefined();
    meter.modelDefault("resolved-model", "medium");
    meter.metadata({ reasoningEffort: "invalid" });
    meter.modelDefault("resolved-model", "medium");
    expect(meter.snapshot().telemetry.defaultReasoningEffort).toBeUndefined();
    expect(() => parseProgress({ ...meter.snapshot(), telemetry: { ...meter.snapshot().telemetry, defaultReasoningEffort: "private-provider-value" } })).toThrow("INVALID_RESULT");
  });
  it("retains totals for the next anchor but never guesses a missing or reset fork baseline", () => {
    const legacy = new ProgressMeter();
    legacy.appUsage(usage(1030, 107));
    expect(legacy.snapshot().telemetry.usage).toEqual(emptyUsage());
    expect(legacy.usageTotal()).toEqual(usage(1030, 107));
    const reset = new ProgressMeter();
    reset.appBaseline(usage(1000, 100));
    reset.appUsage(usage(10, 2));
    expect(reset.snapshot().telemetry.usage).toEqual(emptyUsage());
    reset.appUsage(usage(1010, 102));
    expect(reset.snapshot().telemetry.usage).toEqual(emptyUsage());
  });
  it("aggregates SDK per-turn completion usage and does not double count cached/reasoning subsets", () => {
    const meter = new ProgressMeter();
    meter.sdkUsage({ input_tokens: 10, cached_input_tokens: 3, output_tokens: 4, reasoning_output_tokens: 2 });
    meter.sdkUsage({ input_tokens: 20, cached_input_tokens: 5, output_tokens: 6, reasoning_output_tokens: 0 });
    expect(meter.snapshot().telemetry.usage).toEqual({ inputTokens: 30, cachedInputTokens: 8, outputTokens: 10, reasoningOutputTokens: 2, totalTokens: 40 });
  });
  it("exposes only allowlisted quota fields from the same account and merges sparse windows", () => {
    const meter = new ProgressMeter();
    meter.rateLimits({ rateLimitsByLimitId: { codex: { primary: { usedPercent: 0, windowDurationMins: 300, resetsAt: 1800000000 }, secondary: { usedPercent: 25, windowDurationMins: 10080, resetsAt: null }, credits: { id: "credit-secret" } } }, accountId: "account-secret", email: "private@example.test" });
    meter.rateLimits({ rateLimits: { limitId: "codex", primary: { usedPercent: 2, windowDurationMins: null, resetsAt: null }, secondary: null } }, true);
    expect(meter.snapshot().telemetry.rateLimits?.windows).toEqual([
      { id: "codex:primary", usedPercent: 2, windowMinutes: null, resetsAt: null },
      { id: "codex:secondary", usedPercent: 25, windowMinutes: 10080, resetsAt: null },
    ]);
    expect(JSON.stringify(meter.snapshot())).not.toMatch(/secret|email|credits/);
    expect(publicRateLimits({ rateLimits: { primary: null } })).toBeNull();
  });
  it("keeps snapshots immutable, uses provider timing when available, and rejects unbounded/provider extensions", () => {
    const snapshots: RuntimeProgress[] = [];
    const meter = new ProgressMeter((value) => snapshots.push(value));
    meter.timing({ startedAt: 1800000000, completedAt: 1800000001, durationMs: 1234 });
    meter.finish("완료");
    expect(snapshots[0]!.phase).toBe("starting");
    expect(meter.snapshot().telemetry).toMatchObject({ elapsedMs: 1234, finishedAt: new Date(1800000001000).toISOString() });
    for (const invalid of [{ ...meter.snapshot(), revision: 0 }, { ...meter.snapshot(), draftText: "a".repeat(12001) }, { ...meter.snapshot(), telemetry: { ...meter.snapshot().telemetry, raw: "private" } }]) expect(() => parseProgress(invalid)).toThrow("INVALID_RESULT");
  });
});

describe("safe structured response streaming", () => {
  it("streams only a top-level summary with chunked escapes, ignoring reasoning, tool args and nested keys", () => {
    expect(summaryDraft('raw reasoning')).toBe("");
    expect(summaryDraft('{"tool":{"summary":"private"},"summary":"응답')).toBe("응답");
    expect(summaryDraft('{"summary":"one\\nline\\u')).toBe("one\nline");
    expect(summaryDraft('{"summary":"one\\nline\\u0021\\')).toBe("one\nline!");
    expect(summaryDraft('{"summary":"escaped \\"quote')).toBe('escaped "quote');
    expect(summaryDraft('{"recommendations":[],"summary":"완료","safetyWarnings":["other"]}')).toBe("완료");
  });
});
