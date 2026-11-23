import { randomUUID } from "node:crypto";

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import type { WorkerConfig } from "./config.js";
import { PostgresNotificationStore, type ClaimedJob } from "./database.js";
import type { WorkerLogger } from "./logger.js";
import { prepareNotification } from "./notification-content.js";

const { Pool } = pg;
const now = new Date("2036-01-01T00:00:00.000Z");
const startsAt = new Date("2036-01-02T03:00:00.000Z");
const userId = randomUUID();
const taskId = randomUUID();
const blockId = randomUUID();
const digestScheduleId = randomUUID();
const subscriptionId = randomUUID();
const instanceId = `worker-integration-${randomUUID()}`;
const databaseUrl = process.env.DATABASE_URL!;
const admin = new Pool({ connectionString: databaseUrl, max: 1 });
const silentLogger: WorkerLogger = {
  info() {},
  warn() {},
  error() {},
};

function makeConfig(): WorkerConfig {
  return {
    mode: "active",
    host: "127.0.0.1",
    port: 3002,
    instanceId,
    databaseUrl,
    databasePoolMax: 2,
    databaseIdleTimeoutMs: 20_000,
    databaseConnectionTimeoutMs: 10_000,
    vapid: { subject: "mailto:test@example.com", publicKey: "public", privateKey: "private" },
    readyToken: "r".repeat(32),
    wakeSecret: "w".repeat(32),
    wakeReplayWindowMs: 300_000,
    wakeBodyLimitBytes: 1_024,
    wakeRateLimitPerMinute: 60,
    recoveryIntervalMs: 600_000,
    idleScanIntervalMs: 3_600_000,
    leaseMs: 120_000,
    batchSize: 50,
    jobConcurrency: 5,
    pushConcurrency: 5,
    pushTimeoutMs: 10_000,
    maxDeliveryAttempts: 8,
    healthchecksPingUrl: null,
    discordWebhookUrl: null,
  };
}

function quoteIdentifier(value: string): string {
  return `"${value.replaceAll('"', '""')}"`;
}

function quoteLiteral(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

const store = new PostgresNotificationStore(makeConfig(), silentLogger);
const secondStore = new PostgresNotificationStore(
  { ...makeConfig(), instanceId: `${instanceId}-second` },
  silentLogger,
);

async function insertTestJob(scheduledAt: Date) {
  const id = randomUUID();
  await admin.query(
    `insert into notification_jobs (
       id, user_id, kind, schedule_key, source_type, source_id,
       scheduled_at, expires_at, available_at
     ) values ($1, $2, 'test', $3, 'test', null, $4, $5, $4)`,
    [id, userId, `test:${id}`, scheduledAt, new Date(scheduledAt.getTime() + 10 * 60_000)],
  );
  return id;
}

beforeAll(async () => {
  await admin.query(
    `insert into users (id, email, time_zone) values ($1, $2, 'Asia/Seoul')`,
    [userId, `worker-${randomUUID()}@life-os.local`],
  );
  await admin.query(
    `insert into tasks (id, user_id, title, status) values ($1, $2, 'worker test', 'active')`,
    [taskId, userId],
  );
  await admin.query(
    `insert into time_blocks (id, user_id, task_id, starts_at, ends_at, time_zone)
     values ($1, $2, $3, $4, $5, 'Asia/Seoul')`,
    [blockId, userId, taskId, startsAt, new Date(startsAt.getTime() + 60 * 60_000)],
  );
  await admin.query(
    `insert into push_subscriptions (id, user_id, endpoint, p256dh, auth)
     values ($1, $2, $3, 'test-p256dh', 'test-auth')`,
    [subscriptionId, userId, `https://push.example.invalid/${randomUUID()}`],
  );
  await admin.query(
    `insert into notification_preferences (user_id, kind, enabled, local_time, lead_minutes)
     values
       ($1, 'today_digest', true, '10:00', null),
       ($1, 'time_block_reminder', true, null, 10)`,
    [userId],
  );
  await admin.query(
    `insert into today_digest_schedules (
       id, user_id, local_time, enabled, only_if_unacknowledged
     ) values ($1, $2, '10:00', true, false)`,
    [digestScheduleId, userId],
  );
  await admin.query(
    `insert into notification_dispatch_control (id, owner, updated_by)
     values ('notifications', 'worker', 'worker-integration')
     on conflict (id) do update set owner = 'worker', updated_by = 'worker-integration'`,
  );
  await admin.query(
    `insert into notification_jobs (
       user_id, kind, schedule_key, source_type, source_id,
       scheduled_at, expires_at, available_at
     ) values (
       $1, 'today_digest', 'today-digest:2036-01-02', 'today_digest', null,
       '2036-01-02T01:00:00.000Z', '2036-01-02T05:00:00.000Z',
       '2036-01-02T01:00:00.000Z'
     )`,
    [userId],
  );
  await store.connect();
  await secondStore.connect();
  await store.initializeHeartbeat({
    instanceId,
    mode: "active",
    sourceRevision: "integration",
    now,
  });
});

afterAll(async () => {
  await admin.query(`delete from users where id = $1`, [userId]);
  await admin.query(`delete from worker_heartbeats where instance_id = $1`, [instanceId]);
  await admin.query(
    `update notification_dispatch_control
     set owner = 'legacy', updated_by = 'worker-integration-cleanup'
     where id = 'notifications'`,
  );
  await store.close();
  await secondStore.close();
  await admin.end();
});

describe("PostgresNotificationStore", () => {
  it("persists a scheduled idle scan and clears it when the instance restarts", async () => {
    const nextScanAt = new Date(now.getTime() + 60 * 60_000);
    await store.recordScan(instanceId, now, nextScanAt);
    const heartbeat = await admin.query<{ next_scan_at: Date | null }>(
      `select next_scan_at from worker_heartbeats where instance_id = $1`, [instanceId],
    );
    expect(heartbeat.rows[0]?.next_scan_at).toEqual(nextScanAt);
    await store.initializeHeartbeat({ instanceId, mode: "active", sourceRevision: "integration", now });
    const restarted = await admin.query<{ next_scan_at: Date | null }>(
      `select next_scan_at from worker_heartbeats where instance_id = $1`, [instanceId],
    );
    expect(restarted.rows[0]?.next_scan_at).toBeNull();
  });

  it("distinguishes future schedules from processing leases and retry jobs", async () => {
    const baseline = await store.getQueueMetrics(now);
    const jobId = await insertTestJob(new Date(now.getTime() + 30 * 60_000));
    try {
      expect((await store.getQueueMetrics(now)).recoveryNeeded).toBe(baseline.recoveryNeeded);
      await admin.query(
        `update notification_jobs set status = 'processing', lease_token = $2,
           lease_expires_at = $3 where id = $1`,
        [jobId, randomUUID(), new Date(now.getTime() + 120_000)],
      );
      expect((await store.getQueueMetrics(now)).recoveryNeeded).toBe(baseline.recoveryNeeded + 1);
      await admin.query(
        `update notification_jobs set status = 'partial', completed_at = null,
           lease_token = null, lease_expires_at = null, scheduled_at = $2,
           expires_at = $3, available_at = $4 where id = $1`,
        [jobId, new Date(now.getTime() - 600_000), new Date(now.getTime() - 1),
          new Date(now.getTime() + 60_000)],
      );
      expect((await store.getQueueMetrics(now)).recoveryNeeded).toBe(baseline.recoveryNeeded + 1);
      await admin.query(
        `update notification_jobs set expires_at = $2 where id = $1`,
        [jobId, new Date(now.getTime() + 120_000)],
      );
      expect((await store.getQueueMetrics(now)).recoveryNeeded).toBe(baseline.recoveryNeeded + 1);
      await admin.query(`update notification_jobs set completed_at = $2 where id = $1`, [jobId, now]);
      expect((await store.getQueueMetrics(now)).recoveryNeeded).toBe(baseline.recoveryNeeded);
    } finally {
      await admin.query(`delete from notification_jobs where id = $1`, [jobId]);
    }
  });

  it("uses timestamp cutoffs when cleaning expired history", async () => {
    const cleanup = await store.cleanupHistory(now);
    const currentHeartbeat = await admin.query(
      `select 1 from worker_heartbeats where instance_id = $1`,
      [instanceId],
    );

    expect(cleanup.jobs).toBe(0);
    expect(cleanup.heartbeats).toBeGreaterThanOrEqual(0);
    expect(currentHeartbeat.rowCount).toBe(1);
  });

  it("continues the migrated future digest horizon without a cutover-day catch-up", async () => {
    const first = await store.reconcileSchedules(now);
    expect(first).toEqual({ digestJobs: 1, timeBlockJobs: 1, workReminderJobs: 0, canceledJobs: 0 });

    const second = await store.reconcileSchedules(now);
    expect(second).toEqual({ digestJobs: 0, timeBlockJobs: 0, workReminderJobs: 0, canceledJobs: 0 });
    const jobs = await admin.query<{ kind: string; schedule_key: string }>(
      `select kind, schedule_key from notification_jobs where user_id = $1 order by schedule_key`,
      [userId],
    );
    expect(jobs.rows).toHaveLength(3);
    expect(jobs.rows).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "time_block_reminder", schedule_key: `time-block:${blockId}` }),
      expect.objectContaining({ kind: "today_digest", schedule_key: "today-digest:2036-01-02" }),
      expect.objectContaining({
        kind: "today_digest",
        schedule_key: `today-digest:${digestScheduleId}:2036-01-03`,
      }),
    ]));
  });

  it("keeps the current digest horizon claimable after it becomes due but before expiry", async () => {
    const digestDueAt = new Date("2036-01-02T01:00:00.000Z");

    await store.reconcileSchedules(digestDueAt);
    const claimed = await store.claimDueJobs({
      now: digestDueAt,
      limit: 10,
      leaseToken: randomUUID(),
      leaseMs: 120_000,
    });
    const digest = claimed.find((job) => job.scheduleKey === "today-digest:2036-01-02");

    expect(digest).toMatchObject({ kind: "today_digest", status: "processing" });
    expect(await store.loadDigestContext(digest!, "2036-01-02")).toMatchObject({
      enabled: true,
      scheduleId: digestScheduleId,
      scheduleEnabled: true,
      localTime: "10:00",
      onlyIfUnacknowledged: false,
      acknowledgedAt: null,
      timeZone: "Asia/Seoul",
    });
    expect(await store.completeJob(
      digest!,
      { status: "pending", availableAt: digestDueAt, completedAt: null },
      digestDueAt,
    )).toBe(true);
  });

  it("cancels an unmatched legacy digest instead of duplicating it", async () => {
    const orphanId = randomUUID();
    await admin.query(
      `insert into notification_jobs (
         id, user_id, kind, schedule_key, source_type, source_id,
         scheduled_at, expires_at, available_at
       ) values (
         $1, $2, 'today_digest', 'today-digest:2036-01-04', 'today_digest', null,
         '2036-01-04T02:00:00.000Z', '2036-01-04T06:00:00.000Z',
         '2036-01-04T02:00:00.000Z'
       )`,
      [orphanId, userId],
    );

    const result = await store.reconcileSchedules(now);
    const orphan = await admin.query<{ status: string }>(
      `select status from notification_jobs where id = $1`,
      [orphanId],
    );

    expect(result.canceledJobs).toBe(1);
    expect(orphan.rows[0]?.status).toBe("canceled");
  });

  it("creates a canonical job when the matching legacy slot was already canceled", async () => {
    const canceledUserId = randomUUID();
    const canceledScheduleId = randomUUID();
    const canonicalKey = `today-digest:${canceledScheduleId}:2036-01-01`;
    await admin.query(
      `insert into users (id, email, time_zone) values ($1, $2, 'Asia/Seoul')`,
      [canceledUserId, `worker-canceled-${randomUUID()}@life-os.local`],
    );

    try {
      await admin.query(
        `insert into push_subscriptions (user_id, endpoint, p256dh, auth)
         values ($1, $2, 'test-p256dh', 'test-auth')`,
        [canceledUserId, `https://push.example.invalid/${randomUUID()}`],
      );
      await admin.query(
        `insert into notification_preferences (
           user_id, kind, enabled, local_time, lead_minutes
         ) values ($1, 'today_digest', true, '10:00', null)`,
        [canceledUserId],
      );
      await admin.query(
        `insert into today_digest_schedules (
           id, user_id, local_time, enabled, only_if_unacknowledged
         ) values ($1, $2, '10:00', true, false)`,
        [canceledScheduleId, canceledUserId],
      );
      await admin.query(
        `insert into notification_jobs (
           user_id, kind, schedule_key, source_type, source_id, status,
           scheduled_at, expires_at, available_at, completed_at
         ) values (
           $1, 'today_digest', 'today-digest:2036-01-01', 'today_digest', null,
           'canceled', '2036-01-01T01:00:00.000Z', '2036-01-01T05:00:00.000Z',
           '2036-01-01T01:00:00.000Z', $2
         )`,
        [canceledUserId, now],
      );

      await store.reconcileSchedules(now);
      const canonical = await admin.query<{
        source_id: string | null;
        status: string;
      }>(
        `select source_id, status
         from notification_jobs
         where user_id = $1 and schedule_key = $2`,
        [canceledUserId, canonicalKey],
      );

      expect(canonical.rows[0]).toEqual({
        source_id: canceledScheduleId,
        status: "pending",
      });
    } finally {
      await admin.query(`delete from users where id = $1`, [canceledUserId]);
    }
  });

  it("preserves a skipped elapsed slot while keeping two future canonical jobs", async () => {
    const skippedUserId = randomUUID();
    const skippedScheduleId = randomUUID();
    await admin.query(
      `insert into users (id, email, time_zone) values ($1, $2, 'Asia/Seoul')`,
      [skippedUserId, `worker-skipped-${randomUUID()}@life-os.local`],
    );

    try {
      await admin.query(
        `insert into push_subscriptions (user_id, endpoint, p256dh, auth)
         values ($1, $2, 'test-p256dh', 'test-auth')`,
        [skippedUserId, `https://push.example.invalid/${randomUUID()}`],
      );
      await admin.query(
        `insert into notification_preferences (
           user_id, kind, enabled, local_time, lead_minutes
         ) values ($1, 'today_digest', true, '08:00', null)`,
        [skippedUserId],
      );
      await admin.query(
        `insert into today_digest_schedules (
           id, user_id, local_time, enabled, only_if_unacknowledged
         ) values ($1, $2, '08:00', true, true)`,
        [skippedScheduleId, skippedUserId],
      );
      await admin.query(
        `insert into notification_jobs (
           user_id, kind, schedule_key, source_type, source_id, status,
           scheduled_at, expires_at, available_at, completed_at,
           last_error_code
         ) values
           (
             $1, 'today_digest', $2, 'today_digest', $3, 'skipped',
             '2035-12-31T23:00:00.000Z', '2036-01-01T03:00:00.000Z',
             '2035-12-31T23:00:00.000Z', $4,
             'TODAY_ACKNOWLEDGEMENT_CLEARED_AFTER_SCHEDULE'
           ),
           (
             $1, 'today_digest', $5, 'today_digest', $3, 'pending',
             '2036-01-01T23:00:00.000Z', '2036-01-02T03:00:00.000Z',
             '2036-01-01T23:00:00.000Z', null, null
           ),
           (
             $1, 'today_digest', $6, 'today_digest', $3, 'pending',
             '2036-01-02T23:00:00.000Z', '2036-01-03T03:00:00.000Z',
             '2036-01-02T23:00:00.000Z', null, null
           )`,
        [
          skippedUserId,
          `today-digest:${skippedScheduleId}:2036-01-01`,
          skippedScheduleId,
          now,
          `today-digest:${skippedScheduleId}:2036-01-02`,
          `today-digest:${skippedScheduleId}:2036-01-03`,
        ],
      );

      await store.reconcileSchedules(now);
      const jobs = await admin.query<{
        schedule_key: string;
        status: string;
        revision: number;
      }>(
        `select schedule_key, status, revision
         from notification_jobs
         where user_id = $1 and source_id = $2
         order by schedule_key`,
        [skippedUserId, skippedScheduleId],
      );

      expect(jobs.rows).toEqual([
        {
          schedule_key: `today-digest:${skippedScheduleId}:2036-01-01`,
          status: "skipped",
          revision: 1,
        },
        {
          schedule_key: `today-digest:${skippedScheduleId}:2036-01-02`,
          status: "pending",
          revision: 1,
        },
        {
          schedule_key: `today-digest:${skippedScheduleId}:2036-01-03`,
          status: "pending",
          revision: 1,
        },
      ]);
    } finally {
      await admin.query(`delete from users where id = $1`, [skippedUserId]);
    }
  });

  it("cancels and restores only acknowledgement-gated digest slots", async () => {
    const followUpScheduleId = randomUUID();
    const localDate = "2036-01-01";
    const currentKey = `today-digest:${followUpScheduleId}:${localDate}`;
    await admin.query(
      `insert into today_digest_schedules (
         id, user_id, local_time, enabled, only_if_unacknowledged
       ) values ($1, $2, '15:00', true, true)`,
      [followUpScheduleId, userId],
    );

    try {
      expect((await store.reconcileSchedules(now)).digestJobs).toBe(2);
      await admin.query(
        `insert into today_digest_acknowledgements (user_id, local_date, acknowledged_at)
         values ($1, $2, $3)`,
        [userId, localDate, now],
      );

      const acknowledgedResult = await store.reconcileSchedules(now);
      const acknowledgedJob = await admin.query<{ status: string }>(
        `select status from notification_jobs
         where user_id = $1 and schedule_key = $2`,
        [userId, currentKey],
      );
      const unconditionalLegacy = await admin.query<{ status: string }>(
        `select status from notification_jobs
         where user_id = $1 and schedule_key = 'today-digest:2036-01-02'`,
        [userId],
      );
      expect(acknowledgedResult.canceledJobs).toBe(1);
      expect(acknowledgedJob.rows[0]?.status).toBe("canceled");
      expect(unconditionalLegacy.rows[0]?.status).not.toBe("canceled");

      await admin.query(
        `delete from today_digest_acknowledgements
         where user_id = $1 and local_date = $2`,
        [userId, localDate],
      );
      const restoredResult = await store.reconcileSchedules(now);
      const restoredJob = await admin.query<{ status: string }>(
        `select status from notification_jobs
         where user_id = $1 and schedule_key = $2`,
        [userId, currentKey],
      );
      expect(restoredResult.digestJobs).toBe(1);
      expect(restoredJob.rows[0]?.status).toBe("pending");
    } finally {
      await admin.query(
        `delete from notification_jobs where user_id = $1 and source_id = $2`,
        [userId, followUpScheduleId],
      );
      await admin.query(`delete from today_digest_schedules where id = $1`, [followUpScheduleId]);
      await admin.query(
        `delete from today_digest_acknowledgements where user_id = $1 and local_date = $2`,
        [userId, localDate],
      );
    }
  });

  it("claims with SELECT-only access to the dispatch control table", async () => {
    const dueAt = new Date("2036-01-01T01:30:00.000Z");
    const testJobId = await insertTestJob(dueAt);
    const roleName = `life_os_worker_test_${randomUUID().replaceAll("-", "")}`;
    const rolePassword = randomUUID();
    const roleIdentifier = quoteIdentifier(roleName);
    const databaseName = new URL(databaseUrl).pathname.split("/").filter(Boolean).at(-1)!;
    const restrictedUrl = new URL(databaseUrl);
    restrictedUrl.username = roleName;
    restrictedUrl.password = rolePassword;
    const restrictedStore = new PostgresNotificationStore(
      { ...makeConfig(), databaseUrl: restrictedUrl.toString() },
      silentLogger,
    );

    try {
      await admin.query(
        `create role ${roleIdentifier} login password ${quoteLiteral(rolePassword)}`,
      );
      await admin.query(
        `grant connect on database ${quoteIdentifier(databaseName)} to ${roleIdentifier}`,
      );
      await admin.query(`grant usage on schema public to ${roleIdentifier}`);
      await admin.query(
        `grant select on notification_dispatch_control to ${roleIdentifier}`,
      );
      await admin.query(
        `grant select, update on notification_jobs to ${roleIdentifier}`,
      );
      await admin.query(
        `grant usage on type notification_dispatch_owner, notification_job_status,
           notification_kind to ${roleIdentifier}`,
      );
      await restrictedStore.connect();
      await admin.query(
        `update notification_dispatch_control
         set owner = 'legacy', updated_by = 'worker-integration'
         where id = 'notifications'`,
      );
      expect(await restrictedStore.claimDueJobs({
        now: dueAt,
        limit: 1,
        leaseToken: randomUUID(),
        leaseMs: 120_000,
      })).toEqual([]);

      await admin.query(
        `update notification_dispatch_control
         set owner = 'worker', updated_by = 'worker-integration'
         where id = 'notifications'`,
      );
      const [claimed] = await restrictedStore.claimDueJobs({
        now: dueAt,
        limit: 1,
        leaseToken: randomUUID(),
        leaseMs: 120_000,
      });

      expect(claimed).toMatchObject({ id: testJobId, status: "processing" });
      expect(await restrictedStore.completeJob(
        claimed!,
        { status: "skipped", errorCode: "TEST", completedAt: dueAt },
        dueAt,
      )).toBe(true);
    } finally {
      await restrictedStore.close().catch(() => undefined);
      await admin.query(
        `update notification_dispatch_control
         set owner = 'worker', updated_by = 'worker-integration'
         where id = 'notifications'`,
      );
      await admin.query(`delete from notification_jobs where id = $1`, [testJobId]);
      await admin.query(`drop owned by ${roleIdentifier}`).catch(() => undefined);
      await admin.query(`drop role if exists ${roleIdentifier}`).catch(() => undefined);
    }
  });

  it("lets only one of two stores claim the same due job", async () => {
    const dueAt = new Date("2036-01-01T02:00:00.000Z");
    const testJobId = await insertTestJob(dueAt);
    const [first, second] = await Promise.all([
      store.claimDueJobs({ now: dueAt, limit: 1, leaseToken: randomUUID(), leaseMs: 120_000 }),
      secondStore.claimDueJobs({
        now: dueAt,
        limit: 1,
        leaseToken: randomUUID(),
        leaseMs: 120_000,
      }),
    ]);
    const claimed = [...first, ...second];
    expect(claimed).toHaveLength(1);
    expect(claimed[0]).toMatchObject({ id: testJobId, status: "processing", attempts: 1 });
    expect(await store.completeJob(
      claimed[0]!,
      { status: "skipped", errorCode: "TEST", completedAt: dueAt },
      dueAt,
    )).toBe(true);
  });

  it("recovers an expired lease and permits a new claim", async () => {
    const dueAt = new Date("2036-01-01T03:00:00.000Z");
    const testJobId = await insertTestJob(dueAt);
    const [first] = await store.claimDueJobs({
      now: dueAt,
      limit: 1,
      leaseToken: randomUUID(),
      leaseMs: 30_000,
    });
    expect(first?.id).toBe(testJobId);
    await admin.query(
      `update notification_jobs set lease_expires_at = now() - interval '1 second' where id = $1`,
      [testJobId],
    );
    expect(await store.verifyClaim(first!)).toBe(false);
    expect(await store.renewLeases([testJobId], first!.leaseToken, dueAt, 120_000)).toBe(0);
    expect(await store.completeJob(
      first!,
      { status: "sent", completedAt: dueAt },
      dueAt,
    )).toBe(false);
    const recoveredAt = new Date(dueAt.getTime() + 30_001);
    expect(await secondStore.recoverStaleLeases(recoveredAt)).toBe(1);
    const [reclaimed] = await secondStore.claimDueJobs({
      now: recoveredAt,
      limit: 1,
      leaseToken: randomUUID(),
      leaseMs: 120_000,
    });
    expect(reclaimed).toMatchObject({ id: testJobId, attempts: 2 });
    expect(reclaimed?.leaseToken).not.toBe(first?.leaseToken);
    await secondStore.completeJob(
      reclaimed!,
      { status: "skipped", errorCode: "TEST", completedAt: recoveredAt },
      recoveredAt,
    );
  });

  it("rejects verification and completion after a revision race", async () => {
    const dueAt = new Date("2036-01-01T04:00:00.000Z");
    const testJobId = await insertTestJob(dueAt);
    const [claimed] = await store.claimDueJobs({
      now: dueAt,
      limit: 1,
      leaseToken: randomUUID(),
      leaseMs: 120_000,
    });
    expect(claimed?.id).toBe(testJobId);
    await admin.query(
      `update notification_jobs set
         revision = revision + 1,
         status = 'pending',
         lease_token = null,
         lease_expires_at = null,
         updated_at = $2
       where id = $1`,
      [testJobId, dueAt],
    );
    expect(await store.verifyClaim(claimed!)).toBe(false);
    expect(await store.completeJob(
      claimed!,
      { status: "sent", completedAt: dueAt },
      dueAt,
    )).toBe(false);
    await admin.query(`delete from notification_jobs where id = $1`, [testJobId]);
  });

  it("preserves a refreshed subscription and retries a stale 410 delivery", async () => {
    const dueAt = new Date("2036-01-01T05:00:00.000Z");
    const testJobId = await insertTestJob(dueAt);
    const [claimed] = await store.claimDueJobs({
      now: dueAt,
      limit: 1,
      leaseToken: randomUUID(),
      leaseMs: 120_000,
    });
    const [target] = await store.getOrCreateDeliveryTargets(claimed!, dueAt);
    const refreshedAt = new Date(dueAt.getTime() + 1_000);
    await admin.query(
      `update push_subscriptions set
         p256dh = 'refreshed-p256dh',
         auth = 'refreshed-auth',
         updated_at = $2
       where id = $1`,
      [subscriptionId, refreshedAt],
    );

    await store.recordDeliveryGone(target!, dueAt);

    const subscription = await admin.query<{
      p256dh: string;
      auth: string;
      updated_at: Date;
    }>(
      `select p256dh, auth, updated_at from push_subscriptions where id = $1`,
      [subscriptionId],
    );
    expect(subscription.rows[0]).toMatchObject({
      p256dh: "refreshed-p256dh",
      auth: "refreshed-auth",
      updated_at: refreshedAt,
    });
    const delivery = await admin.query<{
      status: string;
      attempts: number;
      available_at: Date;
      last_error_code: string;
    }>(
      `select status, attempts, available_at, last_error_code
       from notification_job_deliveries where id = $1`,
      [target!.deliveryId],
    );
    expect(delivery.rows[0]).toMatchObject({
      status: "retrying",
      attempts: 1,
      available_at: dueAt,
      last_error_code: "SUBSCRIPTION_REFRESHED",
    });
    await admin.query(`delete from notification_jobs where id = $1`, [testJobId]);
  });

  it("deletes a matching stale subscription and marks its 410 delivery gone", async () => {
    const dueAt = new Date("2036-01-01T06:00:00.000Z");
    const testJobId = await insertTestJob(dueAt);
    const [claimed] = await store.claimDueJobs({
      now: dueAt,
      limit: 1,
      leaseToken: randomUUID(),
      leaseMs: 120_000,
    });
    const [target] = await store.getOrCreateDeliveryTargets(claimed!, dueAt);

    await store.recordDeliveryGone(target!, dueAt);

    const subscription = await admin.query(
      `select 1 from push_subscriptions where id = $1`,
      [subscriptionId],
    );
    expect(subscription.rowCount).toBe(0);
    const delivery = await admin.query<{
      status: string;
      attempts: number;
      last_error_code: string;
    }>(
      `select status, attempts, last_error_code
       from notification_job_deliveries where id = $1`,
      [target!.deliveryId],
    );
    expect(delivery.rows[0]).toMatchObject({
      status: "gone",
      attempts: 1,
      last_error_code: "SUBSCRIPTION_GONE",
    });
    await admin.query(`delete from notification_jobs where id = $1`, [testJobId]);
  });

  it("cancels outstanding schedules after the final subscription disappears", async () => {
    await admin.query(`delete from push_subscriptions where user_id = $1`, [userId]);
    const result = await store.reconcileSchedules(new Date("2036-01-01T02:00:00.000Z"));
    expect(result.canceledJobs).toBe(3);
    const active = await admin.query(
      `select 1 from notification_jobs
       where user_id = $1
         and (status in ('pending', 'processing') or (status = 'partial' and completed_at is null))`,
      [userId],
    );
    expect(active.rowCount).toBe(0);
  });

  it("recovers daily work reminders, revalidates sources and ownership, and protects sent daily keys", async () => {
    const owner = randomUUID(); const stranger = randomUUID(); const dueTask = randomUUID(); const foreignTask = randomUUID(); const reviewProject = randomUUID(); const trashedProject = randomUUID();
    try {
      await admin.query(`insert into users (id, email, time_zone) values ($1, $2, 'Asia/Seoul'), ($3, $4, 'Asia/Seoul')`, [owner, `work-${owner}@life-os.local`, stranger, `work-${stranger}@life-os.local`]);
      await admin.query(`insert into tasks (id, user_id, title, status, due_on) values ($1, $2, 'due work', 'active', '2036-01-01'), ($3, $4, 'foreign work', 'active', '2036-01-01')`, [dueTask, owner, foreignTask, stranger]);
      await admin.query(`insert into projects (id, user_id, name, status, review_interval_days, created_at) values ($1, $2, 'review work', 'on_hold', 7, '2035-12-20T00:00:00Z')`, [reviewProject, owner]);
      await admin.query(`insert into projects (id, user_id, name, status, review_interval_days, created_at, deleted_at) values ($1, $2, 'trashed review', 'active', 7, '2035-12-20T00:00:00Z', $3)`, [trashedProject, owner, now]);
      await admin.query(`insert into notification_preferences (user_id, kind, enabled, local_time) values ($1, 'task_due', true, '09:00'), ($1, 'project_review', true, '09:00')`, [owner]);
      await admin.query(`insert into push_subscriptions (user_id, endpoint, p256dh, auth) values ($1, $2, 'key', 'auth')`, [owner, `https://push.example.invalid/${owner}`]);
      expect((await store.reconcileSchedules(now)).workReminderJobs).toBe(4);
      expect((await store.reconcileSchedules(now)).workReminderJobs).toBe(0);
      const claimed = (await store.claimDueJobs({ now, limit: 100, leaseToken: randomUUID(), leaseMs: 120_000 })).filter((job) => job.userId === owner);
      expect(claimed).toHaveLength(2);
      const taskJob = claimed.find((job) => job.kind === "task_due")!;
      const projectJob = claimed.find((job) => job.kind === "project_review")!;
      expect(await prepareNotification(store, taskJob, now)).toMatchObject({ status: "ready", message: { url: `/tasks?taskId=${dueTask}` } });
      expect(await prepareNotification(store, projectJob, now)).toMatchObject({ status: "ready", message: { url: `/projects/${reviewProject}` } });
      await admin.query(`update projects set deleted_at = $2 where id = $1`, [reviewProject, now]);
      expect(await prepareNotification(store, projectJob, now)).toEqual({ status: "skip", code: "SOURCE_INACTIVE" });
      await admin.query(`update projects set deleted_at = null where id = $1`, [reviewProject]);
      await admin.query(`update tasks set status = 'done', completed_at = $2 where id = $1`, [dueTask, now]);
      await admin.query(`update projects set last_reviewed_at = $2 where id = $1`, [reviewProject, now]);
      expect(await prepareNotification(store, taskJob, now)).toEqual({ status: "skip", code: "SOURCE_INACTIVE" });
      expect(await prepareNotification(store, projectJob, now)).toEqual({ status: "skip", code: "SOURCE_NOT_DUE" });
      await admin.query(`update notification_jobs set source_id = $2 where id = $1`, [taskJob.id, foreignTask]);
      expect((await store.loadWorkReminderContext(taskJob))?.title).toBeNull();
      await admin.query(`update tasks set status = 'active', completed_at = null where id = $1`, [dueTask]);
      await admin.query(`update notification_jobs set source_id = $2, status = 'sent', completed_at = $3, lease_token = null, lease_expires_at = null where id = $1`, [taskJob.id, dueTask, now]);
      await admin.query(`update notification_preferences set local_time = '10:00' where user_id = $1`, [owner]);
      await store.reconcileSchedules(now);
      const sent = await admin.query(`select status, scheduled_at from notification_jobs where id = $1`, [taskJob.id]);
      expect(sent.rows[0]).toEqual({ status: "sent", scheduled_at: now });
      await admin.query(`update notification_preferences set enabled = false where user_id = $1`, [owner]);
      await store.reconcileSchedules(now);
      expect((await admin.query(`select 1 from notification_jobs where user_id = $1 and status in ('pending', 'processing')`, [owner])).rowCount).toBe(0);
    } finally { await admin.query(`delete from users where id in ($1, $2)`, [owner, stranger]); }
  });

  it("reconciles and prepares project reminders with the documented read-only project grant", async () => {
    const owner = randomUUID();
    const projectId = randomUUID();
    const roleName = `life_os_worker_test_${randomUUID().replaceAll("-", "")}`;
    const rolePassword = randomUUID();
    const roleIdentifier = quoteIdentifier(roleName);
    const databaseName = new URL(databaseUrl).pathname.split("/").filter(Boolean).at(-1)!;
    const restrictedUrl = new URL(databaseUrl);
    restrictedUrl.username = roleName;
    restrictedUrl.password = rolePassword;
    const restrictedStore = new PostgresNotificationStore(
      { ...makeConfig(), databaseUrl: restrictedUrl.toString() },
      silentLogger,
    );
    const restrictedQueries = new Pool({ connectionString: restrictedUrl.toString(), max: 1 });
    let roleCreated = false;

    try {
      await admin.query(`create role ${roleIdentifier} login password ${quoteLiteral(rolePassword)}`);
      roleCreated = true;
      await admin.query(`grant connect on database ${quoteIdentifier(databaseName)} to ${roleIdentifier}`);
      await admin.query(`grant usage on schema public to ${roleIdentifier}`);
      // Match docs/notifications-worker.md, initially omitting the newly needed
      // projects grant to reproduce the existing-deployment upgrade failure.
      await admin.query(`grant select on users, tasks, time_blocks, external_events, calendar_mutation_queue, notification_preferences,
        today_digest_schedules, today_digest_acknowledgements, notification_dispatch_control to ${roleIdentifier}`);
      await admin.query(`grant select, update, delete on push_subscriptions to ${roleIdentifier}`);
      await admin.query(`grant select, insert, update, delete on notification_jobs,
        notification_job_deliveries, worker_heartbeats to ${roleIdentifier}`);
      await admin.query(`grant usage on type notification_dispatch_owner, notification_job_status,
        notification_kind, notification_preference_kind, notification_delivery_status,
        notification_worker_mode to ${roleIdentifier}`);
      await admin.query(`insert into users (id, email, time_zone) values ($1, $2, 'Asia/Seoul')`, [owner, `worker-acl-${owner}@life-os.local`]);
      await admin.query(`insert into projects (id, user_id, name, status, review_interval_days, created_at)
        values ($1, $2, '검토 권한 테스트', 'active', 7, '2035-12-20T00:00:00Z')`, [projectId, owner]);
      await admin.query(`insert into notification_preferences (user_id, kind, enabled, local_time)
        values ($1, 'project_review', true, '09:00')`, [owner]);
      await admin.query(`insert into push_subscriptions (user_id, endpoint, p256dh, auth)
        values ($1, $2, 'key', 'auth')`, [owner, `https://push.example.invalid/${owner}`]);
      await restrictedStore.connect();

      await expect(restrictedStore.reconcileSchedules(now)).rejects.toMatchObject({ code: "42501" });
      await admin.query(`grant select on public.projects to ${roleIdentifier}`);
      expect((await restrictedStore.reconcileSchedules(now)).workReminderJobs).toBe(2);
      expect((await restrictedStore.reconcileSchedules(now)).workReminderJobs).toBe(0);
      const claimed = await restrictedStore.claimDueJobs({ now, limit: 100, leaseToken: randomUUID(), leaseMs: 120_000 });
      const projectJob = claimed.find((job) => job.userId === owner && job.sourceId === projectId);
      expect(projectJob).toBeDefined();
      expect(await prepareNotification(restrictedStore, projectJob!, now)).toMatchObject({
        status: "ready", message: { body: "검토 권한 테스트", url: `/projects/${projectId}` },
      });
      const privileges = await restrictedQueries.query<{ can_read: boolean; can_insert: boolean; can_update: boolean; can_delete: boolean }>(
        `select has_table_privilege(current_user, 'public.projects', 'SELECT') as can_read,
          has_table_privilege(current_user, 'public.projects', 'INSERT') as can_insert,
          has_table_privilege(current_user, 'public.projects', 'UPDATE') as can_update,
          has_table_privilege(current_user, 'public.projects', 'DELETE') as can_delete`,
      );
      expect(privileges.rows[0]).toEqual({ can_read: true, can_insert: false, can_update: false, can_delete: false });
      await expect(restrictedQueries.query(`insert into projects (user_id, name) values ($1, 'forbidden')`, [owner])).rejects.toMatchObject({ code: "42501" });
      await expect(restrictedQueries.query(`update projects set last_reviewed_at = $2 where id = $1`, [projectId, now])).rejects.toMatchObject({ code: "42501" });
      await expect(restrictedQueries.query(`delete from projects where id = $1`, [projectId])).rejects.toMatchObject({ code: "42501" });
      expect((await admin.query(`select name, last_reviewed_at from projects where id = $1`, [projectId])).rows[0])
        .toEqual({ name: "검토 권한 테스트", last_reviewed_at: null });
    } finally {
      await restrictedStore.close().catch(() => undefined);
      await restrictedQueries.end();
      await admin.query(`delete from users where id = $1`, [owner]);
      if (roleCreated) {
        await admin.query(`drop owned by ${roleIdentifier}`);
        await admin.query(`drop role ${roleIdentifier}`);
      }
    }
  });
});


it("blocks send-time reminder context for paused, conflicted and orphan calendar events", async () => {
  const owner = randomUUID(); const calendar = randomUUID(); const event = randomUUID(); const task = randomUUID(); const block = randomUUID(); const intent = randomUUID(); const jobId = randomUUID(); const token = randomUUID();
  const starts = new Date("2036-01-02T03:00:00Z"); const ends = new Date("2036-01-02T04:00:00Z");
  try {
    await admin.query(`insert into users (id, email) values ($1, $2)`, [owner, `worker-recovery-${owner}@life-os.local`]);
    await admin.query(`insert into external_calendars (id, user_id, google_calendar_id, name, access_role) values ($1, $2, $3, 'recovery', 'owner')`, [calendar, owner, `worker-${calendar}`]);
    await admin.query(`insert into external_events (id, user_id, external_calendar_id, google_event_id, title, starts_at, ends_at, sync_state) values ($1, $2, $3, $4, 'paused event', $5, $6, 'synced')`, [event, owner, calendar, `event-${event}`, starts, ends]);
    await admin.query(`insert into tasks (id, user_id, title, status) values ($1, $2, 'active reminder task', 'active')`, [task, owner]);
    await admin.query(`insert into time_blocks (id, user_id, task_id, external_calendar_id, external_event_id, starts_at, ends_at, sync_state) values ($1, $2, $3, $4, $5, $6, $7, 'synced')`, [block, owner, task, calendar, event, starts, ends]);
    await admin.query(`insert into notification_preferences (user_id, kind, enabled, lead_minutes) values ($1, 'time_block_reminder', true, 10)`, [owner]);
    await admin.query(`insert into notification_jobs (id, user_id, kind, schedule_key, source_type, source_id, status, scheduled_at, expires_at, available_at, lease_token, lease_expires_at) values ($1, $2, 'time_block_reminder', $3, 'time_block', $4, 'processing', $5, $6, $5, $7, $6)`, [jobId, owner, `time-block-recovery:${block}`, block, now, ends, token]);
    const claimed: ClaimedJob = { id: jobId, userId: owner, kind: "time_block_reminder", scheduleKey: `time-block-recovery:${block}`, sourceType: "time_block", sourceId: block, revision: 1, status: "processing", scheduledAt: now, expiresAt: ends, availableAt: now, attempts: 0, leaseToken: token, leaseExpiresAt: ends };
    expect(await store.loadTimeBlockContext(claimed)).toMatchObject({ enabled: true, taskStatus: "active" });
    await admin.query(`insert into calendar_mutation_queue (id, user_id, external_calendar_id, external_event_id, operation, payload, status) values ($1, $2, $3, $4, 'update_event', '{}'::jsonb, 'paused')`, [intent, owner, calendar, event]);
    expect(await store.loadTimeBlockContext(claimed)).toMatchObject({ enabled: false });
    expect(await prepareNotification(store, claimed, now)).toMatchObject({ status: "skip" });
    await admin.query(`update calendar_mutation_queue set status = 'conflict' where id = $1`, [intent]);
    expect(await store.loadTimeBlockContext(claimed)).toMatchObject({ enabled: false });
    await admin.query(`update calendar_mutation_queue set status = 'canceled' where id = $1`, [intent]);
    await admin.query(`update external_events set recovery_required = true where id = $1`, [event]);
    expect(await store.loadTimeBlockContext(claimed)).toMatchObject({ enabled: false });
    await admin.query(`update external_events set recovery_required = false where id = $1`, [event]);
    expect(await store.loadTimeBlockContext(claimed)).toMatchObject({ enabled: true });
    await admin.query(`update time_blocks set sync_state = 'failed' where id = $1`, [block]);
    expect(await store.loadTimeBlockContext(claimed)).toMatchObject({ enabled: false });
  } finally { await admin.query(`delete from users where id = $1`, [owner]); }
});


it("keeps queue metrics unchanged while excluding completed history from the aggregate scan", async () => {
  const owner = randomUUID();
  await admin.query("insert into users(id,email) values($1,$2)", [owner, `queue-metrics-${owner}@life-os.test`]);
  const before = await store.getQueueMetrics(now);
  try {
    await admin.query(`insert into notification_jobs(user_id, kind, schedule_key, source_type, scheduled_at, available_at, expires_at, status, completed_at)
      select $1, 'test', 'metrics-history:' || n, 'test', $2::timestamptz - interval '1 year',
        $2::timestamptz - interval '1 year', $2::timestamptz - interval '364 days',
        (case n % 5 when 0 then 'sent' when 1 then 'skipped' when 2 then 'canceled' when 3 then 'partial' else 'dead' end)::notification_job_status,
        $2::timestamptz - interval '1 year'
      from generate_series(1, 10000) n`, [owner, now]);
    expect(await store.getQueueMetrics(now)).toEqual(before);
    await admin.query(`insert into notification_jobs(user_id, kind, schedule_key, source_type, scheduled_at, available_at, expires_at, status, completed_at)
      values ($1, 'test', 'metrics-due', 'test', $2::timestamptz - interval '1 hour', $2::timestamptz - interval '1 hour', $2::timestamptz + interval '1 hour', 'pending', null),
        ($1, 'test', 'metrics-retry', 'test', $2::timestamptz - interval '1 hour', $2::timestamptz + interval '1 hour', $2::timestamptz + interval '2 hours', 'partial', null),
        ($1, 'test', 'metrics-dead-boundary', 'test', $2::timestamptz - interval '181 days', $2::timestamptz - interval '181 days', $2::timestamptz - interval '180 days', 'dead', $2::timestamptz - interval '180 days')`, [owner, now]);
    const spy = vi.spyOn(Pool.prototype, "query");
    let query: string;
    let actual: Awaited<ReturnType<typeof store.getQueueMetrics>>;
    try {
      actual = await store.getQueueMetrics(now);
      const calls: readonly (readonly unknown[])[] = spy.mock.calls;
      query = String(calls[0][0]);
    } finally { spy.mockRestore(); }
    expect(actual.pending).toBe(before.pending + 2);
    expect(actual.recoveryNeeded).toBe(before.recoveryNeeded + 2);
    expect(actual.overdue).toBe(before.overdue + 1);
    expect(actual.dead).toBe(before.dead + 1);
    // Compare the public result with the former unfiltered aggregate, including
    // retry timestamps, the 180-day dead boundary, and completed partial jobs.
    const unfiltered = query.slice(0, query.lastIndexOf("\n       where status in"));
    expect(unfiltered.length).toBeGreaterThan(100);
    const baseline = await admin.query(unfiltered, [now, "notifications"]);
    const current = await admin.query(query, [now, "notifications"]);
    expect(current.rows).toEqual(baseline.rows);
    await admin.query("analyze notification_jobs");
    const plans = await Promise.all([unfiltered, query].map(async (text) => {
      const result = await admin.query(`explain (analyze, buffers, format json) ${text}`, [now, "notifications"]);
      return result.rows[0]["QUERY PLAN"][0];
    }));
    console.info("queue_metrics_performance", { historyJobs: 10000, baseline: plans[0], optimized: plans[1] });
  } finally { await admin.query("delete from users where id=$1", [owner]); }
});
