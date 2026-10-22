import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { getDb, getPool } from "@/db/client";
import { agentEvents, agentRuns, externalCalendars, googleConnections, tasks, users } from "@/db/schema";
import { AGENT_LIMITS, cancelAgentRun, claimAgentRun, completeAgentRun, createAgentRun, failAgentRun, getAgentEvents, getAgentRun, heartbeatAgentRun, isAgentQueueIdle } from "@/modules/agent-runs/repository";

const now = new Date("2026-10-16T01:00:00Z");
const ids: string[] = [];
afterEach(async () => { if (ids.length) await getDb().delete(users).where(inArray(users.id, ids.splice(0))); });
afterAll(async () => { await getPool().end(); });
async function fixture() {
  const [user] = await getDb().insert(users).values({ email: `agent-${randomUUID()}@life-os.local` }).returning();
  ids.push(user.id);
  await getDb().insert(googleConnections).values({ userId: user.id, accessTokenEncrypted: "deterministic-invalid-no-network", expiresAt: new Date("2099-01-01"), scope: "calendar" });
  await getDb().insert(externalCalendars).values({ userId: user.id, googleCalendarId: randomUUID(), name: "오늘", kind: "life_os", accessRole: "owner", isSelected: true, syncState: "synced", lastSyncedAt: now });
  const [task] = await getDb().insert(tasks).values({ userId: user.id, title: "추천 작업", status: "active", dueOn: "2026-10-16" }).returning();
  return { user, task };
}
const result = (taskId: string) => ({ summary: "오늘 정리", recommendations: [{ taskId, reason: "오늘 마감" }], safetyWarnings: [] });

describe("durable agent run state", () => {
  it("does not treat queued work or an occupied lease as an idle queue", async () => {
    const { user } = await fixture();
    expect(await isAgentQueueIdle()).toBe(true);
    const run = await createAgentRun(user.id, { requestId: randomUUID() }, now);
    expect(await isAgentQueueIdle()).toBe(false);
    expect(await claimAgentRun("worker", user.id, now)).not.toBeNull();
    expect(await claimAgentRun("other-worker", user.id, now)).toBeNull();
    expect(await isAgentQueueIdle()).toBe(false);
    await cancelAgentRun(user.id, run.id, now);
    expect(await isAgentQueueIdle()).toBe(true);
  });

  it("can start and finish a first attempt after a missed six-minute wake", async () => {
    const { user, task } = await fixture();
    const run = await createAgentRun(user.id, { requestId: randomUUID() }, now);
    const claimedAt = new Date(now.getTime() + 360_000);
    const job = (await claimAgentRun("worker", user.id, claimedAt))!;
    expect(job.deadlineAt).toBe(new Date(claimedAt.getTime() + AGENT_LIMITS.attemptMs).toISOString());
    for (let elapsed = 10_000; elapsed < AGENT_LIMITS.attemptMs; elapsed += 10_000) {
      expect(await heartbeatAgentRun("worker", run.id, job.generation, new Date(claimedAt.getTime() + elapsed))).toBe(true);
    }
    expect((await completeAgentRun("worker", run.id, job.generation, result(task.id), new Date(claimedAt.getTime() + AGENT_LIMITS.attemptMs - 1))).status).toBe("succeeded");
  });
  it("deduplicates creation and atomically grants only one global claim", async () => {
    const { user } = await fixture();
    const other = await fixture();
    const requestId = randomUUID();
    const [first, replay] = await Promise.all([createAgentRun(user.id, { requestId }, now), createAgentRun(user.id, { requestId }, now)]);
    expect(first.id).toBe(replay.id);
    await createAgentRun(other.user.id, { requestId: randomUUID() }, now);
    const claims = await Promise.all([claimAgentRun("worker-a", user.id, now), claimAgentRun("worker-b", other.user.id, now)]);
    expect(claims.filter(Boolean)).toHaveLength(1);
    expect(await getDb().select().from(agentRuns).where(eq(agentRuns.userId, user.id))).toHaveLength(1);
  });
  it("fences cancelled runs and hides results from nonowners", async () => {
    const { user, task } = await fixture();
    const run = await createAgentRun(user.id, { requestId: randomUUID() }, now);
    const claimed = (await claimAgentRun("worker", user.id, now))!;
    await expect(getAgentRun(randomUUID(), run.id, now)).rejects.toMatchObject({ status: 404 });
    await expect(getAgentEvents(randomUUID(), run.id)).rejects.toMatchObject({ status: 404 });
    await expect(cancelAgentRun(randomUUID(), run.id, now)).rejects.toMatchObject({ status: 404 });
    expect((await cancelAgentRun(user.id, run.id, now)).status).toBe("cancelled");
    expect(await heartbeatAgentRun("worker", run.id, claimed.generation, now)).toBe(false);
    await expect(completeAgentRun("worker", run.id, claimed.generation, result(task.id), now)).rejects.toMatchObject({ code: "AGENT_LEASE_LOST" });
    expect((await getAgentRun(user.id, run.id, now)).result).toBeNull();
  });
  it("recovers an expired lease once and rejects the previous generation", async () => {
    const { user, task } = await fixture();
    const run = await createAgentRun(user.id, { requestId: randomUUID() }, now);
    const first = (await claimAgentRun("worker-old", user.id, now))!;
    const reclaimedAt = new Date(now.getTime() + AGENT_LIMITS.leaseMs + 1);
    const second = (await claimAgentRun("worker-new", user.id, reclaimedAt))!;
    expect(second.generation).toBe(first.generation + 1);
    await expect(completeAgentRun("worker-old", run.id, first.generation, result(task.id), reclaimedAt)).rejects.toMatchObject({ code: "AGENT_LEASE_LOST" });
    expect(await heartbeatAgentRun("worker-old", run.id, first.generation, reclaimedAt)).toBe(false);
    expect((await completeAgentRun("worker-new", run.id, second.generation, result(task.id), reclaimedAt)).status).toBe("succeeded");
    // Postgres JSONB reorders keys; a retry still recognizes equivalent output.
    expect((await completeAgentRun("worker-new", run.id, second.generation, result(task.id), new Date(reclaimedAt.getTime() + 300_000))).status).toBe("succeeded");
    expect((await cancelAgentRun(user.id, run.id, reclaimedAt)).status).toBe("succeeded");
    const events = await getAgentEvents(user.id, run.id);
    expect(events.map((item) => item.code)).toEqual(["queued", "claimed", "retrying", "claimed", "succeeded"]);
    expect(new Set(events.map((item) => item.sequence)).size).toBe(events.length);
  });
  it.each([
    { status: "queued" as const, expiresAt: now },
    { status: "running" as const, leaseUntil: now },
    { status: "running" as const, leaseUntil: null },
    { status: "running" as const, deadlineAt: now },
    { status: "running" as const, deadlineAt: null },
    { status: "running" as const, leaseUntil: now, attempts: 2 },
  ])("status reads recover due runs once after checking ownership: %o", async (overrides) => {
    const { user } = await fixture();
    const run = await createAgentRun(user.id, { requestId: randomUUID() }, now);
    if (overrides.status === "running") await claimAgentRun("worker", user.id, now);
    await getDb().update(agentRuns).set(overrides).where(eq(agentRuns.id, run.id));
    await expect(getAgentRun(randomUUID(), run.id, now)).rejects.toMatchObject({ status: 404 });
    const [before] = await getDb().select().from(agentRuns).where(eq(agentRuns.id, run.id));
    expect(before.status).toBe(overrides.status);
    const expected = "expiresAt" in overrides || "attempts" in overrides ? "interrupted" : "queued";
    expect((await getAgentRun(user.id, run.id, now)).status).toBe(expected);
    const events = await getAgentEvents(user.id, run.id);
    expect(events.at(-1)?.code).toBe(expected === "queued" ? "retrying" : "interrupted");
    expect((await getAgentRun(user.id, run.id, now)).status).toBe(expected);
    expect(await getAgentEvents(user.id, run.id)).toEqual(events);
  });
  it("serializes a cancel versus complete race to one terminal outcome", async () => {
    const { user, task } = await fixture();
    const run = await createAgentRun(user.id, { requestId: randomUUID() }, now);
    const claimed = (await claimAgentRun("worker", user.id, now))!;
    const outcomes = await Promise.allSettled([cancelAgentRun(user.id, run.id, now), completeAgentRun("worker", run.id, claimed.generation, result(task.id), now)]);
    const final = await getAgentRun(user.id, run.id, now);
    expect(["cancelled", "succeeded"]).toContain(final.status);
    expect(final.result === null).toBe(final.status === "cancelled");
    if (final.status === "cancelled") expect(outcomes[1]).toMatchObject({ status: "rejected", reason: { code: "AGENT_LEASE_LOST" } });
    expect((await getDb().select().from(agentEvents).where(eq(agentEvents.runId, run.id))).filter((item) => ["cancelled", "succeeded"].includes(item.code))).toHaveLength(1);
  });
  it("rejects unknown, foreign, duplicate and oversized evidence without publishing", async () => {
    const { user, task } = await fixture();
    const other = await fixture();
    const run = await createAgentRun(user.id, { requestId: randomUUID() }, now);
    const claimed = (await claimAgentRun("worker", user.id, now))!;
    for (const bad of [result(randomUUID()), result(other.task.id), { ...result(task.id), recommendations: [result(task.id).recommendations[0], result(task.id).recommendations[0]] }, { ...result(task.id), summary: "a".repeat(70_000) }, { ...result(task.id), rawStdout: "secret" }]) {
      await expect(completeAgentRun("worker", run.id, claimed.generation, bad, now)).rejects.toMatchObject({ code: "AGENT_INVALID_RESULT" });
    }
    expect((await getAgentRun(user.id, run.id, now)).result).toBeNull();
  });
  it("bounds attempts and TTL without limiting daily creation, and replays prior requests", async () => {
    const { user } = await fixture();
    const requestId = randomUUID();
    const run = await createAgentRun(user.id, { requestId }, now);
    let claimed = (await claimAgentRun("worker", user.id, now))!;
    expect((await failAgentRun("worker", run.id, claimed.generation, "runtime_failed", now)).status).toBe("queued");
    claimed = (await claimAgentRun("worker", user.id, now))!;
    expect((await failAgentRun("worker", run.id, claimed.generation, "runtime_failed", now)).status).toBe("failed");
    expect(await claimAgentRun("worker", user.id, now)).toBeNull();
    for (let i = 1; i < 12; i++) await createAgentRun(user.id, { requestId: randomUUID() }, now);
    expect((await createAgentRun(user.id, { requestId: randomUUID() }, now)).status).toBe("queued");
    expect((await createAgentRun(user.id, { requestId }, now)).id).toBe(run.id);
    expect(await claimAgentRun("worker", user.id, new Date(now.getTime() + AGENT_LIMITS.ttlMs + 1))).toBeNull();
    expect((await getDb().select().from(agentRuns).where(eq(agentRuns.userId, user.id))).every((item) => !["running", "queued"].includes(item.status))).toBe(true);
  });
  it("withholds creation when Calendar freshness cannot be established", async () => {
    const { user } = await fixture();
    await getDb().update(externalCalendars).set({ lastSyncedAt: null }).where(eq(externalCalendars.userId, user.id));
    await expect(createAgentRun(user.id, { requestId: randomUUID() }, now)).rejects.toMatchObject({ code: "AGENT_CONTEXT_INCOMPLETE" });
    expect(await getDb().select().from(agentRuns).where(eq(agentRuns.userId, user.id))).toHaveLength(0);
  });
});
