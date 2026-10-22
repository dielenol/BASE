import { getTableColumns } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import type { Pool } from "pg";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { agentActions, agentRuns, agentRunSources } from "@/db/schema";

const mocks = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock("@/db/client", () => ({ getDb: mocks.getDb }));
vi.mock("@/modules/agent-tools/service", () => ({ getTodayContext: vi.fn() }));

import { getAgentRun } from "./repository";

type Run = typeof agentRuns.$inferSelect;
const now = new Date("2026-10-22T01:00:00Z");
const owner = "a973f872-14ed-4dc0-b394-0d0de5e54dd3";
const runId = "34d189b9-98de-4fac-a3d2-8dd421d43f3c";
function runFixture(overrides: Partial<Run> = {}): Run {
  return { id: runId, userId: owner, requestId: "96f4890e-6196-4765-899a-14f337a09815", kind: "today_digest", conversationId: null, prompt: null,
    runtimeBinding: null, runtime: "sdk", runtimeVersion: "2", status: "running", context: {}, result: null, generation: 1, attempts: 1,
    toolCalls: 0, progress: null, startedAt: now, workerId: "worker", leaseUntil: new Date(now.getTime() + 30_000),
    deadlineAt: new Date(now.getTime() + 180_000), expiresAt: new Date(now.getTime() + 600_000), cancelRequestedAt: null,
    finishedAt: null, errorCode: null, eventSequence: 2, createdAt: now, updatedAt: now, ...overrides };
}

function fixture(input = runFixture(), onLock?: (run: Run) => void) {
  let run = { ...input };
  const sources: (typeof agentRunSources.$inferSelect)[] = [];
  const actions: (typeof agentActions.$inferSelect)[] = [];
  const columns = getTableColumns(agentRuns);
  const row = (value: Record<string, unknown>, keys: string[]) => keys.map((key) => value[key] instanceof Date ? value[key].toISOString() : value[key]);
  const query = vi.fn(async (config: string | { text: string }, values: unknown[] = []) => {
    const text = typeof config === "string" ? config : config.text;
    if (text.includes("pg_advisory_xact_lock")) { onLock?.(run); return { rows: [] }; }
    if (text.startsWith("select") && text.includes('from "agent_runs"')) {
      const owned = text.includes('"user_id" =');
      if (owned && !values.includes(run.userId)) return { rows: [] };
      if (!owned && !["queued", "running"].includes(run.status)) return { rows: [] };
      return { rows: [row(run, Object.keys(columns))] };
    }
    if (text.startsWith('update "agent_runs"')) {
      const update = text.slice(0, text.indexOf(" where "));
      for (const match of update.matchAll(/"([^\"]+)" = \$(\d+)/g)) {
        const key = Object.entries(columns).find(([, column]) => column.name === match[1])?.[0];
        if (key) run = { ...run, [key]: values[Number(match[2]) - 1] };
      }
      // PostgreSQL returns timestamp strings; normalize the fixture after writes.
      for (const [key, column] of Object.entries(columns)) {
        if (column.dataType === "date" && typeof run[key as keyof Run] === "string") run = { ...run, [key]: new Date(run[key as keyof Run] as string) };
      }
      return { rows: text.includes(" returning ") ? [row(run, Object.keys(columns))] : [] };
    }
    if (text.includes('from "agent_run_sources"')) return { rows: sources.map((value) => row(value, Object.keys(getTableColumns(agentRunSources)))) };
    if (text.includes('from "agent_actions"')) return { rows: actions.map((value) => row(value, Object.keys(getTableColumns(agentActions)))) };
    return { rows: [] };
  });
  const db = drizzle({ query } as unknown as Pool, { schema });
  const transaction = vi.spyOn(db, "transaction");
  mocks.getDb.mockReturnValue(db);
  return { query, transaction, sources, actions, current: () => run };
}

beforeEach(() => { vi.clearAllMocks(); });

describe("agent status reads", () => {
  it.each(["queued", "running", "cancelled", "failed", "interrupted", "succeeded"] as const)("reads a %s run once without a transaction or write", async (status) => {
    const { query, transaction } = fixture(runFixture({ status }));
    expect(await getAgentRun(owner, runId, now)).toMatchObject({ id: runId, status, generation: 1, sources: [], actions: [] });
    expect(transaction).not.toHaveBeenCalled();
    expect(query).toHaveBeenCalledOnce();
    const [config, values] = query.mock.calls[0]!;
    expect(typeof config === "string" ? config : config.text).toContain('("agent_runs"."id" = $1 and "agent_runs"."user_id" = $2)');
    expect(values).toEqual([runId, owner]);
  });

  it("checks database ownership anew on every read and hides foreign runs before recovery", async () => {
    const { query, transaction } = fixture(runFixture({ leaseUntil: now }));
    await expect(getAgentRun("foreign-owner", runId, now)).rejects.toMatchObject({ status: 404, code: "AGENT_RUN_NOT_FOUND" });
    expect(transaction).not.toHaveBeenCalled();
    expect(query).toHaveBeenCalledOnce();
    fixture();
    await getAgentRun(owner, runId, now);
    await expect(getAgentRun("foreign-owner", runId, now)).rejects.toMatchObject({ status: 404 });
  });

  it("preserves completed progress, evidence order and current proposal status without a transaction", async () => {
    const progress: Run["progress"] = { revision: 4, phase: "finalizing", draftText: "완료 응답", telemetry: {
      model: "test", reasoningEffort: null, startedAt: now.toISOString(), finishedAt: now.toISOString(), elapsedMs: 10,
      usage: { inputTokens: 2, cachedInputTokens: 0, outputTokens: 3, reasoningOutputTokens: 0, totalTokens: 5 }, usageScope: "turn", rateLimits: null,
    } };
    const result = { summary: "완료 응답", recommendations: [], safetyWarnings: [], sourceIds: ["second", "first"], actionIds: ["action-b", "action-a"] };
    const { sources, actions, query, transaction } = fixture(runFixture({ status: "succeeded", result, progress, expiresAt: now, finishedAt: now }));
    for (const sourceId of ["first", "second"]) sources.push({ runId, generation: 1, sourceId, createdAt: now,
      source: { sourceId, kind: "task", id: sourceId, title: sourceId, url: "/tasks", excerpt: "근거", revision: "1" } });
    for (const id of ["action-a", "action-b"]) actions.push({ id, runId, userId: owner, generation: 1, kind: "task_create", payload: { title: id },
      sourceId: null, expectedRevision: null, payloadHash: id, status: id === "action-a" ? "applied" : "pending",
      applicationResult: id === "action-a" ? { id: "new-task", url: "/tasks" } : null, appliedAt: id === "action-a" ? now : null, createdAt: now, updatedAt: now });
    const run = await getAgentRun(owner, runId, now);
    expect(run).toMatchObject({ status: "succeeded", result, progress, finishedAt: now.toISOString() });
    expect(run.sources.map((source) => source.sourceId)).toEqual(["second", "first"]);
    expect(run.actions.map((action) => [action.id, action.status])).toEqual([["action-b", "pending"], ["action-a", "applied"]]);
    expect(run.actions[1]).toMatchObject({ applicationResult: { id: "new-task", url: "/tasks" }, appliedAt: now.toISOString() });
    expect(transaction).not.toHaveBeenCalled();
    expect(query).toHaveBeenCalledTimes(3);
    const actionQuery = query.mock.calls.find(([config]) => typeof config !== "string" && config.text.includes('from "agent_actions"'))!;
    expect(actionQuery[1]).toEqual([owner, runId, 1, "action-b", "action-a"]);
  });

  it("preserves a live cancel-requested run until the existing lease recovery conditions apply", async () => {
    const { transaction } = fixture(runFixture({ cancelRequestedAt: now }));
    expect(await getAgentRun(owner, runId, now)).toMatchObject({ status: "running" });
    expect(transaction).not.toHaveBeenCalled();
  });

  it.each([
    { leaseUntil: now }, { leaseUntil: null }, { deadlineAt: now }, { deadlineAt: null },
  ])("recovers a running lease using the existing locked path for %o", async (overrides) => {
    const { query, transaction, current } = fixture(runFixture(overrides));
    expect(await getAgentRun(owner, runId, now)).toMatchObject({ status: "queued", generation: 1, attempts: 1, errorCode: null });
    expect(transaction).toHaveBeenCalledOnce();
    expect(query.mock.calls.some(([config]) => typeof config !== "string" && config.text.includes("pg_advisory_xact_lock"))).toBe(true);
    expect(current()).toMatchObject({ status: "queued", leaseUntil: null, deadlineAt: null, workerId: null, eventSequence: 3 });
  });

  it.each(["queued", "running"] as const)("interrupts an expired %s run and does not retry exhausted attempts", async (status) => {
    const expired = fixture(runFixture({ status, expiresAt: now }));
    expect(await getAgentRun(owner, runId, now)).toMatchObject({ status: "interrupted", errorCode: "execution_expired", finishedAt: now.toISOString() });
    expect(expired.transaction).toHaveBeenCalledOnce();
    const exhausted = fixture(runFixture({ leaseUntil: now, attempts: 2 }));
    expect(await getAgentRun(owner, runId, now)).toMatchObject({ status: "interrupted", errorCode: "execution_expired" });
    expect(exhausted.current().eventSequence).toBe(3);
  });

  it("rechecks the run inside the lock so a cancellation racing recovery wins", async () => {
    const { current } = fixture(runFixture({ leaseUntil: now }), (run) => { run.status = "cancelled"; run.cancelRequestedAt = now; run.finishedAt = now; });
    expect(await getAgentRun(owner, runId, now)).toMatchObject({ status: "cancelled", finishedAt: now.toISOString() });
    expect(current().eventSequence).toBe(2);
  });
});
