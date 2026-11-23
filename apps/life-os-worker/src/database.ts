import { createHash } from "node:crypto";

import type {
  NotificationDispatchOwner,
  NotificationJobStatus,
  NotificationKind,
  WorkReminderKind,
} from "@life-os/notification-core";
import {
  NOTIFICATION_DISPATCH_CONTROL_ID,
  NOTIFICATION_OWNER_LOCK_KEY,
  getDigestSchedule,
  getNextDigestSchedule,
  getTimeBlockReminderSchedule,
  getTodayDigestScheduleKey,
  getTimeBlockScheduleKey,
  getWorkReminderScheduleKey,
  getWorkReminderSchedules,
  parseTodayDigestScheduleKey,
} from "@life-os/notification-core";
import pg, { type PoolClient, type QueryResultRow } from "pg";

import type { WorkerConfig, WorkerMode } from "./config.js";
import type { WorkerLogger } from "./logger.js";

const { Pool } = pg;
export interface ClaimedJob {
  id: string;
  userId: string;
  kind: NotificationKind;
  scheduleKey: string;
  sourceType: string;
  sourceId: string | null;
  revision: number;
  status: "processing";
  scheduledAt: Date;
  expiresAt: Date;
  availableAt: Date;
  attempts: number;
  leaseToken: string;
  leaseExpiresAt: Date;
}

export interface TimeBlockContext {
  enabled: boolean;
  leadMinutes: number | null;
  startsAt: Date | null;
  timeZone: string | null;
  taskTitle: string | null;
  taskStatus: string | null;
  taskDeletedAt: Date | null;
}

export interface DigestTaskSummary {
  title: string;
  dueOn: string | null;
}

export interface WorkReminderContext {
  enabled: boolean;
  localTime: string | null;
  timeZone: string;
  title: string | null;
  sourceStatus: string | null;
  deletedAt: Date | null;
  dueOn: string | null;
  reviewDueAt: Date | null;
}

export interface DigestContext {
  enabled: boolean;
  scheduleId: string | null;
  scheduleEnabled: boolean;
  localTime: string | null;
  onlyIfUnacknowledged: boolean | null;
  acknowledgedAt: Date | null;
  timeZone: string;
  tasks: DigestTaskSummary[];
  total: number;
  overdue: number;
}

export interface PushDeliveryTarget {
  deliveryId: string;
  subscriptionId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  expirationTime: number | null;
  attempts: number;
}

export interface QueueMetrics {
  owner: NotificationDispatchOwner;
  pending: number;
  recoveryNeeded: number;
  overdue: number;
  dead: number;
  oldestOverdueAt: Date | null;
}

export interface DeliverySummary {
  pending: number;
  sent: number;
  gone: number;
  dead: number;
  nextAvailableAt: Date | null;
}

export interface JobCompletion {
  status: Exclude<NotificationJobStatus, "processing">;
  availableAt?: Date;
  errorCode?: string | null;
  errorMessage?: string | null;
  completedAt?: Date | null;
}

export interface NotificationStore {
  connect(): Promise<void>;
  close(): Promise<void>;
  initializeHeartbeat(input: {
    instanceId: string;
    mode: WorkerMode;
    sourceRevision: string;
    now: Date;
  }): Promise<void>;
  recordScan(instanceId: string, now: Date, nextScanAt?: Date): Promise<void>;
  recordError(instanceId: string, code: string, now: Date): Promise<void>;
  reconcileSchedules(now: Date): Promise<ReconciliationResult>;
  recoverStaleLeases(now: Date): Promise<number>;
  expireOverdueJobs(now: Date): Promise<number>;
  claimDueJobs(input: {
    now: Date;
    limit: number;
    leaseToken: string;
    leaseMs: number;
  }): Promise<ClaimedJob[]>;
  renewLeases(jobIds: string[], leaseToken: string, now: Date, leaseMs: number): Promise<number>;
  getNextDueAt(now: Date): Promise<Date | null>;
  getQueueMetrics(now: Date): Promise<QueueMetrics>;
  verifyClaim(job: ClaimedJob): Promise<boolean>;
  loadTimeBlockContext(job: ClaimedJob): Promise<TimeBlockContext | null>;
  loadDigestContext(job: ClaimedJob, localDate: string): Promise<DigestContext | null>;
  loadWorkReminderContext(job: ClaimedJob): Promise<WorkReminderContext | null>;
  getOrCreateDeliveryTargets(job: ClaimedJob, now: Date): Promise<PushDeliveryTarget[]>;
  recordDeliverySuccess(target: PushDeliveryTarget, now: Date): Promise<void>;
  recordDeliveryGone(target: PushDeliveryTarget, now: Date): Promise<void>;
  recordDeliveryFailure(input: {
    target: PushDeliveryTarget;
    status: "retrying" | "dead";
    availableAt: Date;
    errorCode: string;
    errorMessage: string;
    now: Date;
  }): Promise<void>;
  getDeliverySummary(job: ClaimedJob): Promise<DeliverySummary>;
  completeJob(job: ClaimedJob, completion: JobCompletion, now: Date): Promise<boolean>;
  cleanupHistory(now: Date): Promise<{ jobs: number; heartbeats: number }>;
}

export interface ReconciliationResult {
  digestJobs: number;
  timeBlockJobs: number;
  workReminderJobs: number;
  canceledJobs: number;
}

type ClaimedJobRow = QueryResultRow & ClaimedJob;

function truncate(value: string | null | undefined, max = 500): string | null {
  return value ? value.slice(0, max) : null;
}

export class PostgresNotificationStore implements NotificationStore {
  readonly #pool: InstanceType<typeof Pool>;

  constructor(config: WorkerConfig, private readonly logger: WorkerLogger) {
    this.#pool = new Pool({
      connectionString: config.databaseUrl,
      max: config.databasePoolMax,
      idleTimeoutMillis: config.databaseIdleTimeoutMs,
      connectionTimeoutMillis: config.databaseConnectionTimeoutMs,
      application_name: "life-os-worker",
    });
    this.#pool.on("error", (error: Error) => {
      this.logger.error("database_pool_error", error);
    });
  }

  async connect(): Promise<void> {
    await this.#pool.query("select 1");
  }

  async close(): Promise<void> {
    await this.#pool.end();
  }

  async initializeHeartbeat(input: {
    instanceId: string;
    mode: WorkerMode;
    sourceRevision: string;
    now: Date;
  }): Promise<void> {
    await this.#pool.query(
      `insert into worker_heartbeats (
         instance_id, mode, source_revision, started_at, created_at, updated_at
       ) values ($1, $2, $3, $4, $4, $4)
       on conflict (instance_id) do update set
         mode = excluded.mode,
         source_revision = excluded.source_revision,
         started_at = excluded.started_at,
         last_scan_at = null,
         next_scan_at = null,
         last_success_at = null,
         last_error_at = null,
         last_error_code = null,
         updated_at = excluded.updated_at`,
      [input.instanceId, input.mode, input.sourceRevision, input.now],
    );
  }

  async recordScan(instanceId: string, now: Date, nextScanAt?: Date): Promise<void> {
    await this.#pool.query(
      `update worker_heartbeats set
         last_scan_at = $2,
         next_scan_at = $3,
         last_success_at = $2,
         updated_at = $2
       where instance_id = $1`,
      [instanceId, now, nextScanAt ?? null],
    );
  }

  async recordError(instanceId: string, code: string, now: Date): Promise<void> {
    await this.#pool.query(
      `update worker_heartbeats set
         last_error_at = $3,
         last_error_code = $2,
         updated_at = $3
       where instance_id = $1`,
      [instanceId, truncate(code, 100), now],
    );
  }

  async reconcileSchedules(now: Date): Promise<ReconciliationResult> {
    const client = await this.#pool.connect();
    try {
      await client.query("begin");
      const digestResult = await this.#reconcileDigestSchedules(client, now);
      const timeBlockResult = await this.#reconcileTimeBlockSchedules(client, now);
      const workResult = await this.#reconcileWorkReminderSchedules(client, now);
      await client.query("commit");
      return {
        digestJobs: digestResult.upserted,
        timeBlockJobs: timeBlockResult.upserted,
        workReminderJobs: workResult.upserted,
        canceledJobs: digestResult.canceled + timeBlockResult.canceled + workResult.canceled,
      };
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async #reconcileDigestSchedules(
    client: PoolClient,
    now: Date,
  ): Promise<{ upserted: number; canceled: number }> {
    const preferences = await client.query<{
      scheduleId: string;
      userId: string;
      localTime: string;
      timeZone: string;
      onlyIfUnacknowledged: boolean;
      existingScheduleKey: string | null;
      existingStatus: NotificationJobStatus | null;
      existingScheduledAt: Date | null;
    }>(
      `select
         schedule.id as "scheduleId",
         schedule.user_id as "userId",
         schedule.local_time as "localTime",
         life_user.time_zone as "timeZone",
         schedule.only_if_unacknowledged as "onlyIfUnacknowledged",
         existing_job.schedule_key as "existingScheduleKey",
         existing_job.status as "existingStatus",
         existing_job.scheduled_at as "existingScheduledAt"
       from today_digest_schedules as schedule
       inner join users as life_user on life_user.id = schedule.user_id
       inner join notification_preferences as preference
         on preference.user_id = schedule.user_id
        and preference.kind = 'today_digest'
       left join lateral (
         select job.schedule_key, job.status, job.scheduled_at
         from notification_jobs as job
         where job.user_id = schedule.user_id
           and job.kind = 'today_digest'
           and job.source_id = schedule.id
           and job.expires_at > $1
         order by job.scheduled_at
         limit 1
       ) as existing_job on true
       where schedule.enabled = true
         and preference.enabled = true
         and exists (
           select 1 from push_subscriptions as subscription
           where subscription.user_id = schedule.user_id
             and (subscription.expires_at is null or subscription.expires_at > $1)
         )
       order by schedule.user_id, schedule.local_time, schedule.created_at, schedule.id`,
      [now],
    );

    const legacyJobs = await client.query<{
      id: string;
      userId: string;
      scheduleKey: string;
      scheduledAt: Date;
    }>(
      `select
         id,
         user_id as "userId",
         schedule_key as "scheduleKey",
         scheduled_at as "scheduledAt"
       from notification_jobs
       where kind = 'today_digest'
         and source_id is null
         and status <> 'canceled'
         and expires_at > $1
       order by user_id, scheduled_at, created_at, id`,
      [now],
    );
    type LegacyJob = (typeof legacyJobs.rows)[number];
    type LegacyMatch = {
      job: LegacyJob;
      schedule: ReturnType<typeof getDigestSchedule>;
    };
    const legacyByUser = new Map<string, LegacyJob[]>();
    for (const legacy of legacyJobs.rows) {
      const userJobs = legacyByUser.get(legacy.userId) ?? [];
      userJobs.push(legacy);
      legacyByUser.set(legacy.userId, userJobs);
    }
    const claimedLegacyIds = new Set<string>();
    const legacyMatchesBySchedule = new Map<string, LegacyMatch[]>();
    for (const preference of preferences.rows) {
      for (const legacy of legacyByUser.get(preference.userId) ?? []) {
        if (claimedLegacyIds.has(legacy.id)) continue;
        const parsed = parseTodayDigestScheduleKey(legacy.scheduleKey);
        if (!parsed || parsed.scheduleId !== null) continue;
        let expected: ReturnType<typeof getDigestSchedule>;
        try {
          expected = getDigestSchedule({
            localDate: parsed.localDate,
            localTime: preference.localTime,
            timeZone: preference.timeZone,
          });
        } catch {
          continue;
        }
        if (expected.scheduledAt.getTime() !== legacy.scheduledAt.getTime()) continue;
        claimedLegacyIds.add(legacy.id);
        const scheduleMatches = legacyMatchesBySchedule.get(preference.scheduleId) ?? [];
        scheduleMatches.push({ job: legacy, schedule: expected });
        legacyMatchesBySchedule.set(preference.scheduleId, scheduleMatches);
      }
    }

    const planned: Array<{
      scheduleId: string;
      userId: string;
      localTime: string;
      timeZone: string;
      onlyIfUnacknowledged: boolean;
      schedule: ReturnType<typeof getDigestSchedule>;
    }> = [];
    const preservedSkippedByUser = new Map<string, Set<string>>();
    for (const preference of preferences.rows) {
      let first = getNextDigestSchedule({
        now,
        localTime: preference.localTime,
        timeZone: preference.timeZone,
      });
      let preservedExisting: ReturnType<typeof getDigestSchedule> | null = null;
      const existing = parseTodayDigestScheduleKey(preference.existingScheduleKey ?? "");
      let skippedCurrent = false;
      if (existing?.scheduleId === preference.scheduleId) {
        const existingSchedule = getDigestSchedule({
          localDate: existing.localDate,
          localTime: preference.localTime,
          timeZone: preference.timeZone,
        });
        skippedCurrent = preference.existingStatus === "skipped"
          && preference.existingScheduledAt !== null
          && preference.existingScheduledAt <= now
          && existingSchedule.expiresAt > now;
        if (skippedCurrent) {
          const userKeys = preservedSkippedByUser.get(preference.userId) ?? new Set<string>();
          userKeys.add(preference.existingScheduleKey!);
          preservedSkippedByUser.set(preference.userId, userKeys);
          first = getNextDigestSchedule({
            now: existingSchedule.expiresAt,
            localTime: preference.localTime,
            timeZone: preference.timeZone,
          });
        } else if (existingSchedule.expiresAt > now) {
          preservedExisting = existingSchedule;
        }
      }
      if (!skippedCurrent) {
        const currentLegacy = (legacyMatchesBySchedule.get(preference.scheduleId) ?? [])
          .map((match) => match.schedule)
          .filter((schedule) => schedule.expiresAt > now)
          .sort((left, right) => left.scheduledAt.getTime() - right.scheduledAt.getTime())[0];
        if (
          currentLegacy
          && (!preservedExisting || currentLegacy.scheduledAt < preservedExisting.scheduledAt)
        ) {
          preservedExisting = currentLegacy;
        }
        if (preservedExisting) first = preservedExisting;
      }
      const second = getNextDigestSchedule({
        now: first.expiresAt,
        localTime: preference.localTime,
        timeZone: preference.timeZone,
      });
      planned.push(
        { ...preference, schedule: first },
        { ...preference, schedule: second },
      );
    }

    const userIds = [...new Set(planned.map((entry) => entry.userId))];
    const localDates = [...new Set(planned.map((entry) => entry.schedule.localDate))];
    const acknowledgementRows = userIds.length > 0 && localDates.length > 0
      ? await client.query<{ userId: string; localDate: string }>(
          `select user_id as "userId", local_date::text as "localDate"
           from today_digest_acknowledgements
           where user_id = any($1::uuid[])
             and local_date = any($2::date[])`,
          [userIds, localDates],
        )
      : { rows: [] };
    const acknowledged = new Set(
      acknowledgementRows.rows.map((row) => `${row.userId}:${row.localDate}`),
    );

    let upserted = 0;
    const desiredByUser = new Map(
      [...preservedSkippedByUser].map(([userId, scheduleKeys]) => [
        userId,
        new Set(scheduleKeys),
      ]),
    );
    for (const entry of planned) {
      const scheduleKey = getTodayDigestScheduleKey(
        entry.scheduleId,
        entry.schedule.localDate,
      );
      if (
        entry.onlyIfUnacknowledged
        && acknowledged.has(`${entry.userId}:${entry.schedule.localDate}`)
      ) {
        continue;
      }
      let desired = desiredByUser.get(entry.userId);
      if (!desired) {
        desired = new Set();
        desiredByUser.set(entry.userId, desired);
      }
      const legacy = (legacyMatchesBySchedule.get(entry.scheduleId) ?? []).find((candidate) =>
        candidate.schedule.localDate === entry.schedule.localDate
        && candidate.job.scheduledAt.getTime() === entry.schedule.scheduledAt.getTime());
      if (legacy) {
        desired.add(legacy.job.scheduleKey);
        continue;
      }
      desired.add(scheduleKey);
      const result = await client.query(
        `insert into notification_jobs (
           user_id, kind, schedule_key, source_type, source_id, revision, status,
           scheduled_at, expires_at, available_at, attempts,
           lease_token, lease_expires_at, last_error_code, last_error_message,
           completed_at, created_at, updated_at
         ) values (
           $1, 'today_digest', $2, 'today_digest', $3, 1, 'pending',
           $4, $5, $6, 0, null, null, null, null, null, $7, $7
         )
         on conflict (user_id, schedule_key) do update set
           source_id = excluded.source_id,
           revision = notification_jobs.revision + 1,
           status = 'pending',
           scheduled_at = excluded.scheduled_at,
           expires_at = excluded.expires_at,
           available_at = excluded.available_at,
           attempts = 0,
           lease_token = null,
           lease_expires_at = null,
           last_error_code = null,
           last_error_message = null,
           completed_at = null,
           updated_at = excluded.updated_at
         where notification_jobs.scheduled_at <> excluded.scheduled_at
            or notification_jobs.expires_at <> excluded.expires_at
            or notification_jobs.source_id is distinct from excluded.source_id
            or notification_jobs.status = 'canceled'`,
        [
          entry.userId,
          scheduleKey,
          entry.scheduleId,
          entry.schedule.scheduledAt,
          entry.schedule.expiresAt,
          entry.schedule.scheduledAt > now ? entry.schedule.scheduledAt : now,
          now,
        ],
      );
      upserted += result.rowCount ?? 0;
    }

    let canceled = 0;
    const digestUsers = await client.query<{ userId: string }>(
      `select distinct user_id as "userId"
       from notification_jobs
       where kind = 'today_digest'
         and (
           status in ('pending', 'processing', 'dead')
           or (status = 'partial' and completed_at is null)
         )`,
    );
    for (const { userId } of digestUsers.rows) {
      const desired = [...(desiredByUser.get(userId) ?? [])];
      const result = desired.length > 0
        ? await client.query(
            `update notification_jobs set
               revision = revision + 1,
               status = 'canceled',
               lease_token = null,
               lease_expires_at = null,
               completed_at = $3,
               updated_at = $3
             where user_id = $1
               and kind = 'today_digest'
               and not (schedule_key = any($2::text[]))
               and (
                 status in ('pending', 'processing', 'dead')
                 or (status = 'partial' and completed_at is null)
               )`,
            [userId, desired, now],
          )
        : await client.query(
            `update notification_jobs set
               revision = revision + 1,
               status = 'canceled',
               lease_token = null,
               lease_expires_at = null,
               completed_at = $2,
               updated_at = $2
             where user_id = $1
               and kind = 'today_digest'
               and (
                 status in ('pending', 'processing', 'dead')
                 or (status = 'partial' and completed_at is null)
               )`,
            [userId, now],
          );
      canceled += result.rowCount ?? 0;
    }
    return { upserted, canceled };
  }

  async #reconcileTimeBlockSchedules(
    client: PoolClient,
    now: Date,
  ): Promise<{ upserted: number; canceled: number }> {
    const blocks = await client.query<{
      id: string;
      userId: string;
      startsAt: Date;
      leadMinutes: number;
    }>(
      `select
         block.id,
         block.user_id as "userId",
         block.starts_at as "startsAt",
         preference.lead_minutes as "leadMinutes"
       from time_blocks as block
       inner join tasks as task
         on task.id = block.task_id and task.user_id = block.user_id
       inner join notification_preferences as preference
         on preference.user_id = block.user_id
        and preference.kind = 'time_block_reminder'
        and preference.enabled = true
       where block.starts_at > $1
         and block.sync_state not in ('failed', 'conflict', 'deleted')
         and not exists (select 1 from external_events e where e.id = block.external_event_id and e.recovery_required = true)
         and not exists (select 1 from calendar_mutation_queue q where q.external_event_id = block.external_event_id and q.status in ('paused', 'conflict'))
         and task.deleted_at is null
         and task.status not in ('done', 'canceled', 'skipped')
         and preference.lead_minutes is not null
         and exists (
           select 1 from push_subscriptions as subscription
           where subscription.user_id = block.user_id
             and (subscription.expires_at is null or subscription.expires_at > $1)
         )`,
      [now],
    );

    let upserted = 0;
    for (const block of blocks.rows) {
      const schedule = getTimeBlockReminderSchedule({
        startsAt: block.startsAt,
        leadMinutes: block.leadMinutes,
      });
      const result = await client.query(
        `insert into notification_jobs (
           user_id, kind, schedule_key, source_type, source_id, revision, status,
           scheduled_at, expires_at, available_at, attempts,
           lease_token, lease_expires_at, last_error_code, last_error_message,
           completed_at, created_at, updated_at
         ) values (
           $1, 'time_block_reminder', $2, 'time_block', $3, 1, 'pending',
           $4, $5, $6, 0, null, null, null, null, null, $7, $7
         )
         on conflict (user_id, schedule_key) do update set
           source_id = excluded.source_id,
           revision = notification_jobs.revision + 1,
           status = 'pending',
           scheduled_at = excluded.scheduled_at,
           expires_at = excluded.expires_at,
           available_at = excluded.available_at,
           attempts = 0,
           lease_token = null,
           lease_expires_at = null,
           last_error_code = null,
           last_error_message = null,
           completed_at = null,
           updated_at = excluded.updated_at
         where notification_jobs.scheduled_at <> excluded.scheduled_at
            or notification_jobs.expires_at <> excluded.expires_at
            or notification_jobs.source_id is distinct from excluded.source_id
            or notification_jobs.status = 'canceled'`,
        [
          block.userId,
          getTimeBlockScheduleKey(block.id),
          block.id,
          schedule.scheduledAt,
          schedule.expiresAt,
          schedule.scheduledAt > now ? schedule.scheduledAt : now,
          now,
        ],
      );
      upserted += result.rowCount ?? 0;
    }

    const canceledResult = await client.query(
      `update notification_jobs as job set
         revision = job.revision + 1,
         status = 'canceled',
         lease_token = null,
         lease_expires_at = null,
         completed_at = $1,
         updated_at = $1
       where job.kind = 'time_block_reminder'
         and (
           job.status in ('pending', 'processing', 'dead')
           or (job.status = 'partial' and job.completed_at is null)
         )
         and not exists (
           select 1
           from time_blocks as block
           inner join tasks as task
             on task.id = block.task_id and task.user_id = block.user_id
           inner join notification_preferences as preference
             on preference.user_id = block.user_id
            and preference.kind = 'time_block_reminder'
            and preference.enabled = true
           where block.id = job.source_id
             and block.user_id = job.user_id
             and block.starts_at > $1
             and block.sync_state not in ('failed', 'conflict', 'deleted')
         and not exists (select 1 from external_events e where e.id = block.external_event_id and e.recovery_required = true)
         and not exists (select 1 from calendar_mutation_queue q where q.external_event_id = block.external_event_id and q.status in ('paused', 'conflict'))
         and task.deleted_at is null
             and task.status not in ('done', 'canceled', 'skipped')
             and preference.lead_minutes is not null
             and exists (
               select 1 from push_subscriptions as subscription
               where subscription.user_id = block.user_id
                 and (subscription.expires_at is null or subscription.expires_at > $1)
             )
         )`,
      [now],
    );
    return { upserted, canceled: canceledResult.rowCount ?? 0 };
  }

  async #reconcileWorkReminderSchedules(client: PoolClient, now: Date): Promise<{ upserted: number; canceled: number }> {
    const sources = await client.query<{
      id: string; userId: string; kind: WorkReminderKind; localTime: string; timeZone: string;
      dueOn: string | null; reviewDueAt: Date | null;
    }>(
      `select source.id, source.user_id as "userId", source.kind,
         preference.local_time as "localTime", life_user.time_zone as "timeZone",
         source.due_on as "dueOn", source.review_due_at as "reviewDueAt"
       from (
         select id, user_id, 'task_due' as kind, due_on::text as due_on, null::timestamptz as review_due_at
         from tasks where deleted_at is null and status not in ('done', 'canceled', 'skipped') and due_on is not null
         union all
         select id, user_id, 'project_review' as kind, null::text as due_on,
           coalesce(last_reviewed_at, created_at) + review_interval_days * interval '24 hours' as review_due_at
         from projects where deleted_at is null and status in ('active', 'on_hold')
       ) as source
       inner join notification_preferences as preference on preference.user_id = source.user_id
         and preference.kind::text = source.kind and preference.enabled = true and preference.local_time is not null
       inner join users as life_user on life_user.id = source.user_id
       where exists (select 1 from push_subscriptions as subscription where subscription.user_id = source.user_id
         and (subscription.expires_at is null or subscription.expires_at > $1))`,
      [now],
    );
    const validKeys: string[] = [];
    let upserted = 0;
    for (const source of sources.rows) {
      for (const schedule of getWorkReminderSchedules({ ...source, now })) {
        const scheduleKey = getWorkReminderScheduleKey(source.kind, source.id, schedule.localDate);
        validKeys.push(`${source.userId}:${scheduleKey}`);
        const result = await client.query(
          `insert into notification_jobs (
             user_id, kind, schedule_key, source_type, source_id, revision, status,
             scheduled_at, expires_at, available_at, attempts, created_at, updated_at
           ) values ($1, $2, $3, $4, $5, 1, 'pending', $6, $7, $8, 0, $9, $9)
           on conflict (user_id, schedule_key) do update set
             revision = notification_jobs.revision + 1, status = 'pending',
             scheduled_at = excluded.scheduled_at, expires_at = excluded.expires_at,
             available_at = excluded.available_at, lease_token = null, lease_expires_at = null,
             completed_at = null, last_error_code = null, last_error_message = null, updated_at = excluded.updated_at
           where notification_jobs.attempts = 0 and notification_jobs.status not in ('sent', 'processing')
             and not exists (select 1 from notification_job_deliveries as delivery where delivery.job_id = notification_jobs.id and delivery.status = 'sent')
             and (notification_jobs.scheduled_at <> excluded.scheduled_at
               or notification_jobs.expires_at <> excluded.expires_at or notification_jobs.status = 'canceled')`,
          [source.userId, source.kind, scheduleKey, source.kind === "task_due" ? "task" : "project", source.id,
            schedule.scheduledAt, schedule.expiresAt, schedule.scheduledAt > now ? schedule.scheduledAt : now, now],
        );
        upserted += result.rowCount ?? 0;
      }
    }
    const canceled = await client.query(
      `update notification_jobs as job set revision = job.revision + 1, status = 'canceled',
         lease_token = null, lease_expires_at = null, completed_at = $1, updated_at = $1
       where job.kind in ('task_due', 'project_review') and job.status in ('pending', 'processing', 'partial', 'dead')
         and not ((job.user_id::text || ':' || job.schedule_key) = any($2::text[]))`,
      [now, validKeys],
    );
    return { upserted, canceled: canceled.rowCount ?? 0 };
  }

  async recoverStaleLeases(now: Date): Promise<number> {
    const result = await this.#pool.query(
      `update notification_jobs set
         status = 'pending',
         available_at = $1,
         lease_token = null,
         lease_expires_at = null,
         last_error_code = 'LEASE_EXPIRED',
         last_error_message = 'The previous worker lease expired before completion.',
         updated_at = $1
       where status = 'processing'
         and lease_expires_at <= $1
         and expires_at > $1`,
      [now],
    );
    return result.rowCount ?? 0;
  }

  async expireOverdueJobs(now: Date): Promise<number> {
    const client = await this.#pool.connect();
    try {
      await client.query("begin");
      await client.query(
        `update notification_job_deliveries as delivery set
           status = 'dead',
           last_error_code = 'NOTIFICATION_EXPIRED',
           last_error_message = 'The notification expired before delivery.',
           updated_at = $1
         from notification_jobs as job
         where delivery.job_id = job.id
           and delivery.job_revision = job.revision
           and delivery.status in ('pending', 'retrying')
           and job.expires_at <= $1
           and (job.status <> 'processing' or job.lease_expires_at <= $1)`,
        [now],
      );
      const result = await client.query(
        `update notification_jobs as job set
           status = case
             when exists (
               select 1 from notification_job_deliveries as delivery
               where delivery.job_id = job.id
                 and delivery.job_revision = job.revision
                 and delivery.status = 'sent'
             ) then 'partial'::notification_job_status
             when exists (
               select 1 from notification_job_deliveries as delivery
               where delivery.job_id = job.id
                 and delivery.job_revision = job.revision
             ) then 'dead'::notification_job_status
             else 'skipped'::notification_job_status
           end,
           lease_token = null,
           lease_expires_at = null,
           last_error_code = 'NOTIFICATION_EXPIRED',
           last_error_message = 'The notification expired before completion.',
           completed_at = $1,
           updated_at = $1
         where job.expires_at <= $1
           and (
             job.status = 'pending'
             or (job.status = 'partial' and job.completed_at is null)
             or (job.status = 'processing' and job.lease_expires_at <= $1)
           )`,
        [now],
      );
      await client.query("commit");
      return result.rowCount ?? 0;
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async claimDueJobs(input: {
    now: Date;
    limit: number;
    leaseToken: string;
    leaseMs: number;
  }): Promise<ClaimedJob[]> {
    const leaseExpiresAt = new Date(input.now.getTime() + input.leaseMs);
    const client = await this.#pool.connect();
    try {
      await client.query("begin");
      await client.query("select pg_advisory_xact_lock_shared(hashtext($1))", [
        NOTIFICATION_OWNER_LOCK_KEY,
      ]);
      const control = await client.query<{ owner: NotificationDispatchOwner }>(
        `select owner
         from notification_dispatch_control
         where id = $1`,
        [NOTIFICATION_DISPATCH_CONTROL_ID],
      );
      if (control.rows[0]?.owner !== "worker") {
        await client.query("commit");
        return [];
      }
      const result = await client.query<ClaimedJobRow>(
        `with due as (
           select id
           from notification_jobs
           where (
               status = 'pending'
               or (status = 'partial' and completed_at is null)
             )
             and scheduled_at <= $1
             and available_at <= $1
             and expires_at > $1
           order by greatest(scheduled_at, available_at), created_at
           for update skip locked
           limit $2
         )
         update notification_jobs as job set
           status = 'processing',
           attempts = job.attempts + 1,
           lease_token = $3,
           lease_expires_at = $4,
           updated_at = $1
         from due
         where job.id = due.id
         returning
           job.id,
           job.user_id as "userId",
           job.kind,
           job.schedule_key as "scheduleKey",
           job.source_type as "sourceType",
           job.source_id as "sourceId",
           job.revision,
           job.status,
           job.scheduled_at as "scheduledAt",
           job.expires_at as "expiresAt",
           job.available_at as "availableAt",
           job.attempts,
           job.lease_token as "leaseToken",
           job.lease_expires_at as "leaseExpiresAt"`,
        [input.now, input.limit, input.leaseToken, leaseExpiresAt],
      );
      await client.query("commit");
      return result.rows;
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async renewLeases(
    jobIds: string[],
    leaseToken: string,
    now: Date,
    leaseMs: number,
  ): Promise<number> {
    if (jobIds.length === 0) return 0;
    const result = await this.#pool.query(
      `update notification_jobs set
         lease_expires_at = $4,
         updated_at = $3
       where id = any($1::uuid[])
         and lease_token = $2
         and status = 'processing'
         and lease_expires_at > $3`,
      [jobIds, leaseToken, now, new Date(now.getTime() + leaseMs)],
    );
    return result.rowCount ?? 0;
  }

  async getNextDueAt(now: Date): Promise<Date | null> {
    const result = await this.#pool.query<{ nextDueAt: Date | null }>(
      `select min(greatest(job.scheduled_at, job.available_at)) as "nextDueAt"
       from notification_jobs as job
       where exists (
           select 1 from notification_dispatch_control as control
           where control.id = $2 and control.owner = 'worker'
         )
         and (
           job.status = 'pending'
           or (job.status = 'partial' and job.completed_at is null)
         )
         and job.expires_at > $1`,
      [now, NOTIFICATION_DISPATCH_CONTROL_ID],
    );
    return result.rows[0]?.nextDueAt ?? null;
  }

  async getQueueMetrics(now: Date): Promise<QueueMetrics> {
    const result = await this.#pool.query<{
      owner: NotificationDispatchOwner | null;
      pending: number;
      recoveryNeeded: number;
      overdue: number;
      dead: number;
      oldestOverdueAt: Date | null;
    }>(
      `select
         (select owner from notification_dispatch_control where id = $2) as owner,
         count(*) filter (
           where status in ('pending', 'processing')
              or (status = 'partial' and completed_at is null)
         )::int as pending,
         count(*) filter (
           where status = 'processing'
              or (
                (status = 'pending' or (status = 'partial' and completed_at is null))
                and (scheduled_at <= $1 or expires_at <= $1)
              )
         )::int as "recoveryNeeded",
         count(*) filter (
           where (
             status in ('pending', 'processing')
             or (status = 'partial' and completed_at is null)
           ) and greatest(scheduled_at, available_at) < $1
         )::int as overdue,
         count(*) filter (
           where status = 'dead' and completed_at >= $1::timestamptz - interval '180 days'
         )::int as dead,
         min(greatest(scheduled_at, available_at)) filter (
           where (
             status in ('pending', 'processing')
             or (status = 'partial' and completed_at is null)
           ) and greatest(scheduled_at, available_at) < $1
         ) as "oldestOverdueAt"
       from notification_jobs
       where status in ('pending', 'processing')
          or (status = 'partial' and completed_at is null)
          or (status = 'dead' and completed_at >= $1::timestamptz - interval '180 days')`,
      [now, NOTIFICATION_DISPATCH_CONTROL_ID],
    );
    const row = result.rows[0];
    return {
      owner: row?.owner ?? "legacy",
      pending: row?.pending ?? 0,
      recoveryNeeded: row?.recoveryNeeded ?? 0,
      overdue: row?.overdue ?? 0,
      dead: row?.dead ?? 0,
      oldestOverdueAt: row?.oldestOverdueAt ?? null,
    };
  }

  async verifyClaim(job: ClaimedJob): Promise<boolean> {
    const result = await this.#pool.query(
      `select 1
       from notification_jobs
       where id = $1
         and revision = $2
         and lease_token = $3
         and status = 'processing'
         and lease_expires_at > now()`,
      [job.id, job.revision, job.leaseToken],
    );
    return result.rowCount === 1;
  }

  async loadTimeBlockContext(job: ClaimedJob): Promise<TimeBlockContext | null> {
    const result = await this.#pool.query<QueryResultRow & TimeBlockContext>(
      `select
         coalesce(preference.enabled, false) and block.id is not null and block.sync_state not in ('failed', 'conflict', 'deleted')
         and not exists (select 1 from external_events e where e.id = block.external_event_id and e.recovery_required = true)
         and not exists (select 1 from calendar_mutation_queue q where q.external_event_id = block.external_event_id and q.status in ('paused', 'conflict')) as enabled,
         preference.lead_minutes as "leadMinutes",
         block.starts_at as "startsAt",
         block.time_zone as "timeZone",
         task.title as "taskTitle",
         task.status as "taskStatus",
         task.deleted_at as "taskDeletedAt"
       from notification_jobs as job
       left join notification_preferences as preference
         on preference.user_id = job.user_id
        and preference.kind = 'time_block_reminder'
       left join time_blocks as block
         on block.id = job.source_id
        and block.user_id = job.user_id
       left join tasks as task
         on task.id = block.task_id
        and task.user_id = job.user_id
       where job.id = $1
         and job.revision = $2
         and job.lease_token = $3
         and job.status = 'processing'
         and job.lease_expires_at > now()`,
      [job.id, job.revision, job.leaseToken],
    );
    return result.rows[0] ?? null;
  }

  async loadWorkReminderContext(job: ClaimedJob): Promise<WorkReminderContext | null> {
    const result = await this.#pool.query<QueryResultRow & WorkReminderContext>(
      `select coalesce(preference.enabled, false) as enabled, preference.local_time as "localTime",
         life_user.time_zone as "timeZone", coalesce(task.title, project.name) as title,
         coalesce(task.status::text, project.status::text) as "sourceStatus", coalesce(task.deleted_at, project.deleted_at) as "deletedAt",
         task.due_on::text as "dueOn",
         coalesce(project.last_reviewed_at, project.created_at) + project.review_interval_days * interval '24 hours' as "reviewDueAt"
       from notification_jobs as job
       inner join users as life_user on life_user.id = job.user_id
       left join notification_preferences as preference on preference.user_id = job.user_id and preference.kind::text = job.kind::text
       left join tasks as task on job.kind = 'task_due' and task.id = job.source_id and task.user_id = job.user_id
       left join projects as project on job.kind = 'project_review' and project.id = job.source_id and project.user_id = job.user_id
       where job.id = $1 and job.revision = $2 and job.lease_token = $3
         and job.status = 'processing' and job.lease_expires_at > now()`,
      [job.id, job.revision, job.leaseToken],
    );
    return result.rows[0] ?? null;
  }

  async loadDigestContext(job: ClaimedJob, localDate: string): Promise<DigestContext | null> {
    const context = await this.#pool.query<{
      enabled: boolean;
      scheduleId: string | null;
      scheduleEnabled: boolean;
      localTime: string | null;
      onlyIfUnacknowledged: boolean | null;
      acknowledgedAt: Date | null;
      timeZone: string;
    }>(
      `select
         coalesce(preference.enabled, false) as enabled,
         schedule.id as "scheduleId",
         coalesce(schedule.enabled, false) as "scheduleEnabled",
         schedule.local_time as "localTime",
         schedule.only_if_unacknowledged as "onlyIfUnacknowledged",
         acknowledgement.acknowledged_at as "acknowledgedAt",
         life_user.time_zone as "timeZone"
       from notification_jobs as job
       inner join users as life_user on life_user.id = job.user_id
       left join notification_preferences as preference
         on preference.user_id = job.user_id
        and preference.kind = 'today_digest'
       left join lateral (
         select candidate.*
         from today_digest_schedules as candidate
         where candidate.user_id = job.user_id
           and (
             candidate.id = job.source_id
             or (
               job.source_id is null
               and to_char(
                 job.scheduled_at at time zone life_user.time_zone,
                 'YYYY-MM-DD'
               ) = $4
               and to_char(
                 job.scheduled_at at time zone life_user.time_zone,
                 'HH24:MI'
               ) = candidate.local_time
             )
           )
         order by
           case when candidate.id = job.source_id then 0 else 1 end,
           candidate.created_at,
           candidate.id
         limit 1
       ) as schedule on true
       left join today_digest_acknowledgements as acknowledgement
         on acknowledgement.user_id = job.user_id
        and acknowledgement.local_date = $4::date
       where job.id = $1
         and job.revision = $2
         and job.lease_token = $3
         and job.status = 'processing'
         and job.lease_expires_at > now()`,
      [job.id, job.revision, job.leaseToken, localDate],
    );
    const settings = context.rows[0];
    if (!settings) return null;

    const taskRows = await this.#pool.query<{
      title: string;
      dueOn: string | null;
      total: number;
      overdue: number;
    }>(
      `with today_tasks as (
         select title, due_on, priority, planned_on, created_at
         from tasks
         where user_id = $1
           and deleted_at is null
           and (
             planned_on = $2::date
             or due_on <= $2::date
             or (status = 'active' and planned_on is null and due_on is null)
           )
           and status not in ('inbox', 'done', 'canceled', 'skipped')
           and (series_id is null or parent_task_id is null)
       )
       select
         title,
         due_on::text as "dueOn",
         count(*) over ()::int as total,
         count(*) filter (where due_on < $2::date) over ()::int as overdue
       from today_tasks
       order by priority desc, planned_on, due_on, created_at desc
       limit 3`,
      [job.userId, localDate],
    );

    return {
      ...settings,
      tasks: taskRows.rows.map(({ title, dueOn }) => ({ title, dueOn })),
      total: taskRows.rows[0]?.total ?? 0,
      overdue: taskRows.rows[0]?.overdue ?? 0,
    };
  }

  async getOrCreateDeliveryTargets(job: ClaimedJob, now: Date): Promise<PushDeliveryTarget[]> {
    const client = await this.#pool.connect();
    try {
      await client.query("begin");
      await client.query(
        `delete from push_subscriptions
         where user_id = $1 and expires_at is not null and expires_at <= $2`,
        [job.userId, now],
      );
      const subscriptions = await client.query<{
        id: string;
        endpoint: string;
      }>(
        `select id, endpoint
         from push_subscriptions
         where user_id = $1 and (expires_at is null or expires_at > $2)`,
        [job.userId, now],
      );
      for (const subscription of subscriptions.rows) {
        await client.query(
          `insert into notification_job_deliveries (
             job_id, job_revision, subscription_id, endpoint_hash,
             status, attempts, available_at, created_at, updated_at
           ) values ($1, $2, $3, $4, 'pending', 0, $5, $5, $5)
           on conflict (job_id, job_revision, endpoint_hash) do nothing`,
          [
            job.id,
            job.revision,
            subscription.id,
            createHash("sha256").update(subscription.endpoint).digest("hex"),
            now,
          ],
        );
      }
      await client.query(
        `update notification_job_deliveries set
           status = 'gone',
           last_error_code = 'SUBSCRIPTION_MISSING',
           last_error_message = 'The push subscription no longer exists.',
           updated_at = $3
         where job_id = $1
           and job_revision = $2
           and subscription_id is null
           and status in ('pending', 'retrying')`,
        [job.id, job.revision, now],
      );
      const targets = await client.query<QueryResultRow & PushDeliveryTarget>(
         `select
           delivery.id as "deliveryId",
           subscription.id as "subscriptionId",
           subscription.endpoint,
           subscription.p256dh,
           subscription.auth,
           case when subscription.expires_at is null
             then null
             else extract(epoch from subscription.expires_at) * 1000
           end as "expirationTime",
           delivery.attempts
         from notification_job_deliveries as delivery
         inner join push_subscriptions as subscription
           on subscription.id = delivery.subscription_id
         where delivery.job_id = $1
           and delivery.job_revision = $2
           and delivery.status in ('pending', 'retrying')
           and delivery.available_at <= $3
           and (subscription.expires_at is null or subscription.expires_at > $3)
         order by delivery.created_at`,
        [job.id, job.revision, now],
      );
      await client.query("commit");
      return targets.rows.map((target) => ({
        ...target,
        expirationTime: target.expirationTime === null ? null : Number(target.expirationTime),
      }));
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async recordDeliverySuccess(target: PushDeliveryTarget, now: Date): Promise<void> {
    const client = await this.#pool.connect();
    try {
      await client.query("begin");
      const updated = await client.query(
        `update notification_job_deliveries set
           status = 'sent',
           attempts = attempts + 1,
           sent_at = $2,
           last_error_code = null,
           last_error_message = null,
           updated_at = $2
         where id = $1 and status in ('pending', 'retrying')`,
        [target.deliveryId, now],
      );
      if ((updated.rowCount ?? 0) > 0) {
        await client.query(
          `update push_subscriptions set last_used_at = $2, updated_at = $2 where id = $1`,
          [target.subscriptionId, now],
        );
      }
      await client.query("commit");
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async recordDeliveryGone(target: PushDeliveryTarget, now: Date): Promise<void> {
    const client = await this.#pool.connect();
    try {
      await client.query("begin");
      const deleted = await client.query(
        `delete from push_subscriptions
         where id = $1
           and p256dh = $2
           and auth = $3
         returning id`,
        [target.subscriptionId, target.p256dh, target.auth],
      );
      const subscriptionRemains = (deleted.rowCount ?? 0) === 0
        && (await client.query(
          `select 1 from push_subscriptions where id = $1`,
          [target.subscriptionId],
        )).rowCount === 1;
      await client.query(
        `update notification_job_deliveries set
           status = $2,
           attempts = attempts + 1,
           available_at = $3,
           last_error_code = $4,
           last_error_message = $5,
           updated_at = $3
         where id = $1 and status in ('pending', 'retrying')`,
        subscriptionRemains
          ? [
              target.deliveryId,
              "retrying",
              now,
              "SUBSCRIPTION_REFRESHED",
              "The push subscription changed while delivery was in flight.",
            ]
          : [
              target.deliveryId,
              "gone",
              now,
              "SUBSCRIPTION_GONE",
              "The push provider reported an expired subscription.",
            ],
      );
      await client.query("commit");
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async recordDeliveryFailure(input: {
    target: PushDeliveryTarget;
    status: "retrying" | "dead";
    availableAt: Date;
    errorCode: string;
    errorMessage: string;
    now: Date;
  }): Promise<void> {
    await this.#pool.query(
      `update notification_job_deliveries set
         status = $2,
         attempts = attempts + 1,
         available_at = $3,
         last_error_code = $4,
         last_error_message = $5,
         updated_at = $6
       where id = $1 and status in ('pending', 'retrying')`,
      [
        input.target.deliveryId,
        input.status,
        input.availableAt,
        truncate(input.errorCode, 100),
        truncate(input.errorMessage),
        input.now,
      ],
    );
  }

  async getDeliverySummary(job: ClaimedJob): Promise<DeliverySummary> {
    const result = await this.#pool.query<{
      pending: number;
      sent: number;
      gone: number;
      dead: number;
      nextAvailableAt: Date | null;
    }>(
      `select
         count(*) filter (where status in ('pending', 'retrying'))::int as pending,
         count(*) filter (where status = 'sent')::int as sent,
         count(*) filter (where status = 'gone')::int as gone,
         count(*) filter (where status = 'dead')::int as dead,
         min(available_at) filter (where status in ('pending', 'retrying')) as "nextAvailableAt"
       from notification_job_deliveries
       where job_id = $1 and job_revision = $2`,
      [job.id, job.revision],
    );
    return result.rows[0] ?? {
      pending: 0,
      sent: 0,
      gone: 0,
      dead: 0,
      nextAvailableAt: null,
    };
  }

  async completeJob(job: ClaimedJob, completion: JobCompletion, now: Date): Promise<boolean> {
    const result = await this.#pool.query(
      `update notification_jobs set
         status = $4,
         available_at = coalesce($5, available_at),
         lease_token = null,
         lease_expires_at = null,
         last_error_code = $6,
         last_error_message = $7,
         completed_at = $8,
         updated_at = $9
       where id = $1
         and revision = $2
         and lease_token = $3
         and status = 'processing'
         and lease_expires_at > $9`,
      [
        job.id,
        job.revision,
        job.leaseToken,
        completion.status,
        completion.availableAt ?? null,
        truncate(completion.errorCode, 100),
        truncate(completion.errorMessage),
        completion.completedAt ?? null,
        now,
      ],
    );
    return result.rowCount === 1;
  }

  async cleanupHistory(now: Date): Promise<{ jobs: number; heartbeats: number }> {
    const jobs = await this.#pool.query(
      `delete from notification_jobs
       where (
           status in ('sent', 'skipped', 'canceled')
           and completed_at < $1::timestamptz - interval '90 days'
         ) or (
           status in ('partial', 'dead')
           and completed_at < $1::timestamptz - interval '180 days'
         )`,
      [now],
    );
    const heartbeats = await this.#pool.query(
      `delete from worker_heartbeats
       where updated_at < $1::timestamptz - interval '30 days'`,
      [now],
    );
    return { jobs: jobs.rowCount ?? 0, heartbeats: heartbeats.rowCount ?? 0 };
  }
}
