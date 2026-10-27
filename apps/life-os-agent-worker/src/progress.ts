import { WorkerError } from "./contracts.js";

export interface TokenUsage {
  inputTokens: number | null;
  cachedInputTokens: number | null;
  outputTokens: number | null;
  reasoningOutputTokens: number | null;
  totalTokens: number | null;
}
export interface AccountRateLimits {
  observedAt: string;
  windows: { id: string; usedPercent: number; windowMinutes: number | null; resetsAt: string | null }[];
}
export interface RuntimeProgress {
  revision: number;
  phase: "starting" | "retrieving" | "drafting" | "finalizing";
  draftText: string;
  telemetry: {
    model: string | null;
    reasoningEffort: string | null;
    /** Catalog default, kept separate from an explicitly reported runtime effort. */
    defaultReasoningEffort?: string | null;
    startedAt: string | null;
    finishedAt: string | null;
    elapsedMs: number | null;
    usage: TokenUsage;
    usageScope: "turn";
    rateLimits: AccountRateLimits | null;
  };
}
export type ProgressCallback = (progress: RuntimeProgress) => void;
const usageKeys = ["inputTokens", "cachedInputTokens", "outputTokens", "reasoningOutputTokens", "totalTokens"] as const;
const efforts = ["none", "minimal", "low", "medium", "high", "xhigh", "max", "ultra"];
const record = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === "object" && !Array.isArray(value));
const numeric = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const iso = (value: unknown): value is string => typeof value === "string" && value.length <= 40 && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const exact = (value: Record<string, unknown>, keys: readonly string[]) => Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
export function parseUsage(value: unknown): TokenUsage {
  if (!record(value) || !exact(value, usageKeys) || usageKeys.some((key) => value[key] !== null && !numeric(value[key]))) throw new WorkerError("INVALID_RESULT");
  return structuredClone(value) as unknown as TokenUsage;
}
export const emptyUsage = (): TokenUsage => ({ inputTokens: null, cachedInputTokens: null, outputTokens: null, reasoningOutputTokens: null, totalTokens: null });

/** Accept only the public, bounded telemetry contract; never spread account/provider data. */
export function parseProgress(value: unknown): RuntimeProgress {
  const invalid = () => { throw new WorkerError("INVALID_RESULT"); };
  if (!record(value) || !exact(value, ["revision", "phase", "draftText", "telemetry"]) || !numeric(value.revision) || value.revision < 1 ||
    !["starting", "retrieving", "drafting", "finalizing"].includes(String(value.phase)) || typeof value.draftText !== "string" || value.draftText.length > 12000) return invalid();
  const t = value.telemetry;
  if (!record(t) || !exact(t, ["model", "reasoningEffort", "startedAt", "finishedAt", "elapsedMs", "usage", "usageScope", "rateLimits", ...(Object.hasOwn(t, "defaultReasoningEffort") ? ["defaultReasoningEffort"] : [])]) ||
    !(t.model === null || typeof t.model === "string" && /^[a-zA-Z0-9._:/-]{1,200}$/.test(t.model)) ||
    !(t.reasoningEffort === null || efforts.includes(String(t.reasoningEffort))) ||
    !(t.defaultReasoningEffort === undefined || t.defaultReasoningEffort === null || typeof t.defaultReasoningEffort === "string" && efforts.includes(t.defaultReasoningEffort)) ||
    !(t.startedAt === null || iso(t.startedAt)) || !(t.finishedAt === null || iso(t.finishedAt)) ||
    !(t.elapsedMs === null || numeric(t.elapsedMs)) || t.usageScope !== "turn" || !record(t.usage) || !exact(t.usage, usageKeys) ||
    usageKeys.some((key) => t.usage && record(t.usage) && t.usage[key] !== null && !numeric(t.usage[key]))) return invalid();
  const limits = t.rateLimits;
  if (limits !== null && (!record(limits) || !exact(limits, ["observedAt", "windows"]) || !iso(limits.observedAt) || !Array.isArray(limits.windows) || limits.windows.length > 64 || limits.windows.some((window) =>
    !record(window) || !exact(window, ["id", "usedPercent", "windowMinutes", "resetsAt"]) || typeof window.id !== "string" || !/^[a-zA-Z0-9._:/-]{1,200}$/.test(window.id) ||
    typeof window.usedPercent !== "number" || !Number.isFinite(window.usedPercent) || window.usedPercent < 0 || window.usedPercent > 100 ||
    !(window.windowMinutes === null || numeric(window.windowMinutes)) || !(window.resetsAt === null || iso(window.resetsAt))))) return invalid();
  return structuredClone(value) as unknown as RuntimeProgress;
}

export function publicRateLimits(value: unknown, now = new Date().toISOString()): AccountRateLimits | null {
  if (!record(value)) return null;
  const snapshots = record(value.rateLimitsByLimitId) && Object.keys(value.rateLimitsByLimitId).length
    ? Object.entries(value.rateLimitsByLimitId).map(([id, snapshot]) => ({ id, snapshot }))
    : [{ id: record(value.rateLimits) && typeof value.rateLimits.limitId === "string" ? value.rateLimits.limitId : "codex", snapshot: value.rateLimits }];
  const windows: AccountRateLimits["windows"] = [];
  for (const { id, snapshot } of snapshots.slice(0, 32)) {
    if (!/^[a-zA-Z0-9._:/-]{1,180}$/.test(id) || !record(snapshot)) continue;
    for (const kind of ["primary", "secondary"] as const) {
      const window = snapshot[kind];
      if (!record(window) || typeof window.usedPercent !== "number" || !Number.isFinite(window.usedPercent) || window.usedPercent < 0 || window.usedPercent > 100) continue;
      const reset = numeric(window.resetsAt) && window.resetsAt < 8640000000000 ? new Date(window.resetsAt * 1000).toISOString() : null;
      windows.push({ id: `${id}:${kind}`, usedPercent: window.usedPercent, windowMinutes: numeric(window.windowDurationMins) ? window.windowDurationMins : null, resetsAt: reset });
    }
  }
  return windows.length ? { observedAt: now, windows } : null;
}

/** Extract only a top-level JSON summary string, including a safely decoded partial string. */
export function summaryDraft(text: string): string {
  if (!text.trimStart().startsWith("{")) return "";
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === "{" || char === "[") depth++;
    else if (char === "}" || char === "]") depth--;
    else if (char === '"') {
      const start = i++;
      for (; i < text.length; i++) { if (text[i] === "\\") i++; else if (text[i] === '"') break; }
      if (i >= text.length) return "";
      if (depth !== 1) continue;
      let key: unknown;
      try { key = JSON.parse(text.slice(start, i + 1)); } catch { return ""; }
      const tail = text.slice(i + 1).match(/^\s*:\s*"/);
      if (key !== "summary" || !tail) continue;
      const valueStart = i + 1 + tail[0].length;
      let end = valueStart;
      for (; end < text.length; end++) {
        if (text[end] === '"') break;
        if (text[end] === "\\") {
          if (end + 1 >= text.length) break;
          if (text[end + 1] === "u" && !/^[0-9a-fA-F]{4}$/.test(text.slice(end + 2, end + 6))) break;
          end += text[end + 1] === "u" ? 5 : 1;
        }
      }
      try { return (JSON.parse('"' + text.slice(valueStart, end) + '"') as string).slice(0, 12000); } catch { return ""; }
    }
  }
  return "";
}

export class ProgressMeter {
  private readonly started = Date.now();
  private value: RuntimeProgress = {
    revision: 0, phase: "starting", draftText: "",
    telemetry: { model: null, reasoningEffort: null, startedAt: new Date(this.started).toISOString(), finishedAt: null, elapsedMs: 0, usage: emptyUsage(), usageScope: "turn", rateLimits: null },
  };
  constructor(private readonly callback?: ProgressCallback) { this.emit(); }
  private providerDuration: number | null = null;
  private usesModelDefault = false;
  private emit() {
    this.value.revision++;
    this.value.telemetry.elapsedMs = this.providerDuration ?? Math.max(0, Date.now() - this.started);
    this.callback?.(this.snapshot());
  }
  snapshot(): RuntimeProgress { return structuredClone(this.value); }
  phase(phase: RuntimeProgress["phase"]) { this.value.phase = phase; this.emit(); }
  metadata(value: Record<string, unknown>) {
    const telemetry = this.value.telemetry;
    if (Object.hasOwn(value, "model")) {
      const model = typeof value.model === "string" && /^[a-zA-Z0-9._:/-]{1,200}$/.test(value.model) ? value.model : null;
      if (model !== telemetry.model) { delete telemetry.defaultReasoningEffort; this.usesModelDefault = false; }
      telemetry.model = model;
    }
    if (Object.hasOwn(value, "reasoningEffort")) {
      telemetry.reasoningEffort = typeof value.reasoningEffort === "string" && efforts.includes(value.reasoningEffort) ? value.reasoningEffort : null;
      this.usesModelDefault = value.reasoningEffort === null;
      if (!this.usesModelDefault) delete telemetry.defaultReasoningEffort;
    }
    this.emit();
  }
  modelDefault(model: string, value: unknown) {
    if (!this.usesModelDefault || this.value.telemetry.model !== model || typeof value !== "string" || !efforts.includes(value)) return;
    this.value.telemetry.defaultReasoningEffort = value;
    this.emit();
  }
  rateLimits(value: unknown, sparse = false) {
    const limits = publicRateLimits(value);
    if (!limits) return;
    if (sparse && this.value.telemetry.rateLimits) {
      const windows = new Map(this.value.telemetry.rateLimits.windows.map((window) => [window.id, window]));
      for (const window of limits.windows) windows.set(window.id, window);
      limits.windows = [...windows.values()].slice(0, 64);
    }
    this.value.telemetry.rateLimits = limits;
    this.emit();
  }
  private baseline: TokenUsage | null = null;
  private latestTotal: TokenUsage | undefined;
  private baselineInvalid = false;
  private sdkSamples = 0;
  appBaseline(value: TokenUsage | null) { this.baseline = value ? parseUsage(value) : null; }
  usageTotal(): TokenUsage | undefined { return this.latestTotal ? structuredClone(this.latestTotal) : undefined; }
  appUsage(value: unknown) {
    if (!record(value)) return;
    const previousTotal = this.latestTotal;
    this.latestTotal = Object.fromEntries(usageKeys.map((key) => [key, numeric(value[key]) ? value[key] : null])) as unknown as TokenUsage;
    // last is one provider response. Fork totals include committed history; subtract only a known anchor.
    this.baselineInvalid ||= usageKeys.some((key) => {
      const prior = this.baseline?.[key], previous = previousTotal?.[key], current = this.latestTotal![key];
      return current !== null && (prior != null && current < prior || previous != null && current < previous);
    });
    this.value.telemetry.usage = Object.fromEntries(usageKeys.map((key) => {
      const prior = this.baseline?.[key], current = this.latestTotal![key];
      return [key, !this.baselineInvalid && prior != null && current !== null ? current - prior : null];
    })) as unknown as TokenUsage;
    this.emit();
  }
  timing(turn: Record<string, unknown>) {
    if (numeric(turn.startedAt) && turn.startedAt < 8640000000000) this.value.telemetry.startedAt = new Date(turn.startedAt * 1000).toISOString();
    if (numeric(turn.completedAt) && turn.completedAt < 8640000000000) this.value.telemetry.finishedAt = new Date(turn.completedAt * 1000).toISOString();
    if (numeric(turn.durationMs)) this.providerDuration = turn.durationMs;
    this.emit();
  }
  sdkUsage(value: { input_tokens: number; cached_input_tokens: number; output_tokens: number; reasoning_output_tokens: number }) {
    const mapped = { inputTokens: value.input_tokens, cachedInputTokens: value.cached_input_tokens, outputTokens: value.output_tokens, reasoningOutputTokens: value.reasoning_output_tokens, totalTokens: numeric(value.input_tokens) && numeric(value.output_tokens) ? value.input_tokens + value.output_tokens : null };
    for (const key of usageKeys) {
      const next = mapped[key];
      this.value.telemetry.usage[key] = numeric(next) && (this.sdkSamples === 0 || this.value.telemetry.usage[key] !== null) ? (this.value.telemetry.usage[key] ?? 0) + next : null;
    }
    this.sdkSamples++;
    this.emit();
  }
  message(text: string) { this.value.phase = "drafting"; this.value.draftText = summaryDraft(text); this.emit(); }
  finish(summary?: string) {
    this.value.phase = "finalizing";
    if (summary !== undefined) this.value.draftText = summary.slice(0, 12000);
    this.value.telemetry.finishedAt ??= new Date().toISOString();
    this.emit();
  }
}
