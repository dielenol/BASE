import { relations, sql } from "drizzle-orm";
import type { AgentRunStatus, AgentRunResult, AgentEventCode, AgentIntegrationScope, AgentProposalStatus, AgentRunKind, AgentRuntimeBinding } from "./agent-types.js";
import type { CareerProfileContent, CareerCaseContent, CareerSource, ResumeContent, CareerSubmission, CareerPublicationContent, CareerApplicationStage, CareerApplicationOutcome } from "./career-types.js";
import type { LearningAssignmentSpec, LearningCompetencyAssessment, LearningFeedbackReport } from "./learning-types.js";
import type { ThoughtKind, ThoughtRelationKind, ThinkingSourceSnapshot, ThinkingContext, ThinkingProposalPayload, ThinkingApplicationResult } from "./thinking-types.js";
import {
  AnyPgColumn,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import type { ProjectIconName } from "./project-icons.js";
import type {
  WeeklyReviewFocusItems,
  WeeklyReviewSnapshotV1,
} from "./review-types.js";

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
};

export const projectStatusEnum = pgEnum("project_status", [
  "active",
  "on_hold",
  "completed",
  "archived",
]);
export const taskStatusEnum = pgEnum("task_status", [
  "inbox",
  "active",
  "waiting",
  "someday",
  "done",
  "canceled",
  "skipped",
]);
export const calendarKindEnum = pgEnum("calendar_kind", [
  "family",
  "life_os",
  "visible",
]);
export const syncStateEnum = pgEnum("sync_state", [
  "synced",
  "pending",
  "conflict",
  "failed",
  "deleted",
]);
export const knowledgeDocumentStatusEnum = pgEnum("knowledge_document_status", [
  "draft",
  "published",
  "archived",
]);
export const notionImportStatusEnum = pgEnum("notion_import_status", [
  "preview",
  "confirmed",
  "completed",
  "failed",
]);
export const notificationPreferenceKindEnum = pgEnum("notification_preference_kind", [
  "today_digest",
  "time_block_reminder",
  "task_due",
  "project_review",
]);
export const notificationKindEnum = pgEnum("notification_kind", [
  "today_digest",
  "time_block_reminder",
  "task_due",
  "project_review",
  "test",
]);
export const notificationJobStatusEnum = pgEnum("notification_job_status", [
  "pending",
  "processing",
  "sent",
  "partial",
  "skipped",
  "canceled",
  "dead",
]);
export const notificationDeliveryStatusEnum = pgEnum("notification_delivery_status", [
  "pending",
  "retrying",
  "sent",
  "gone",
  "dead",
]);
export const notificationDispatchOwnerEnum = pgEnum("notification_dispatch_owner", [
  "legacy",
  "paused",
  "worker",
]);
export const notificationWorkerModeEnum = pgEnum("notification_worker_mode", [
  "shadow",
  "active",
]);

export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    email: text("email").notNull(),
    displayName: text("display_name"),
    avatarUrl: text("avatar_url"),
    timeZone: text("time_zone").default("Asia/Seoul").notNull(),
    dayStartTime: text("day_start_time").default("08:00").notNull(),
    dayEndTime: text("day_end_time").default("20:00").notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("users_email_unique").on(sql`lower(${table.email})`),
    check("users_day_window_check", sql`${table.dayStartTime} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and ${table.dayEndTime} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and ${table.dayStartTime} < ${table.dayEndTime}`),
  ],
);

export const googleConnections = pgTable("google_connections", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  accessTokenEncrypted: text("access_token_encrypted").notNull(),
  refreshTokenEncrypted: text("refresh_token_encrypted"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  scope: text("scope").notNull(),
  tokenType: text("token_type").default("Bearer").notNull(),
  lastRefreshAt: timestamp("last_refresh_at", { withTimezone: true }),
  ...timestamps,
});

export const areas = pgTable(
  "areas",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    color: text("color").default("#7c3aed").notNull(),
    position: integer("position").default(0).notNull(),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("areas_user_name_unique").on(table.userId, table.name),
    index("areas_user_position_idx").on(table.userId, table.position),
  ],
);

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    areaId: uuid("area_id").references(() => areas.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    description: text("description"),
    status: projectStatusEnum("status").default("active").notNull(),
    color: text("color").default("#2563eb").notNull(),
    icon: text("icon").$type<ProjectIconName>().default("folder").notNull(),
    dueOn: date("due_on"),
    position: integer("position").default(0).notNull(),
    lastReviewedAt: timestamp("last_reviewed_at", { withTimezone: true }),
    reviewIntervalDays: integer("review_interval_days").default(7).notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    index("projects_user_status_idx").on(table.userId, table.status),
    index("projects_area_idx").on(table.areaId),
  ],
);

export const taskSeries = pgTable(
  "task_series",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    rrule: text("rrule").notNull(),
    timeZone: text("time_zone").default("Asia/Seoul").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    nextOccurrenceAt: timestamp("next_occurrence_at", { withTimezone: true }),
    generatedThrough: timestamp("generated_through", { withTimezone: true }),
    generationHorizonDays: integer("generation_horizon_days").default(45).notNull(),
    taskTemplate: jsonb("task_template").$type<TaskSeriesTemplateNode | Record<string, unknown>>().default({}).notNull(),
    isActive: boolean("is_active").default(true).notNull(),
    ...timestamps,
  },
  (table) => [index("task_series_generation_idx").on(table.userId, table.isActive)],
);

export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    areaId: uuid("area_id").references(() => areas.id, { onDelete: "set null" }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    parentTaskId: uuid("parent_task_id").references((): AnyPgColumn => tasks.id, {
      onDelete: "cascade",
    }),
    seriesId: uuid("series_id").references(() => taskSeries.id, { onDelete: "set null" }),
    seriesOccurrenceAt: timestamp("series_occurrence_at", { withTimezone: true }),
    title: text("title").notNull(),
    notes: text("notes"),
    status: taskStatusEnum("status").default("inbox").notNull(),
    priority: integer("priority").default(0).notNull(),
    plannedOn: date("planned_on"),
    dueOn: date("due_on"),
    durationMinutes: integer("duration_minutes"),
    waitingFor: text("waiting_for"),
    position: integer("position").default(0).notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    canceledAt: timestamp("canceled_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    index("tasks_user_status_idx").on(table.userId, table.status),
    index("tasks_user_planned_idx").on(table.userId, table.plannedOn),
    index("tasks_user_due_idx").on(table.userId, table.dueOn),
    index("tasks_project_idx").on(table.projectId),
    index("tasks_parent_idx").on(table.parentTaskId),
    uniqueIndex("tasks_series_occurrence_unique")
      .on(table.seriesId, table.seriesOccurrenceAt)
      .where(sql`${table.seriesId} is not null and ${table.parentTaskId} is null`),
  ],
);

export const weeklyReviews = pgTable(
  "weekly_reviews",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    weekStart: date("week_start").notNull(),
    currentStep: integer("current_step").default(0).notNull(),
    wentWell: text("went_well").default("").notNull(),
    blockers: text("blockers").default("").notNull(),
    focusItems: jsonb("focus_items")
      .$type<WeeklyReviewFocusItems>()
      .default(["", "", ""])
      .notNull(),
    focusTaskIds: jsonb("focus_task_ids").$type<Array<string | null>>().default([]).notNull(),
    snapshot: jsonb("snapshot").$type<WeeklyReviewSnapshotV1>(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("weekly_reviews_user_week_unique").on(table.userId, table.weekStart),
    uniqueIndex("weekly_reviews_user_open_unique")
      .on(table.userId)
      .where(sql`${table.completedAt} is null`),
    index("weekly_reviews_user_completed_idx").on(table.userId, table.completedAt),
    check(
      "weekly_reviews_current_step_check",
      sql`${table.currentStep} between 0 and 5`,
    ),
    check(
      "weekly_reviews_completion_snapshot_check",
      sql`(${table.completedAt} is null and ${table.snapshot} is null) or (${table.completedAt} is not null and ${table.snapshot} is not null)`,
    ),
  ],
);

export const tags = pgTable(
  "tags",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    color: text("color").default("#64748b").notNull(),
    ...timestamps,
  },
  (table) => [uniqueIndex("tags_user_name_unique").on(table.userId, table.name)],
);

export const taskTags = pgTable(
  "task_tags",
  {
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    tagId: uuid("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.taskId, table.tagId] })],
);

export const externalCalendars = pgTable(
  "external_calendars",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    googleCalendarId: text("google_calendar_id").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    kind: calendarKindEnum("kind").default("visible").notNull(),
    accessRole: text("access_role").notNull(),
    color: text("color").default("#64748b").notNull(),
    timeZone: text("time_zone").default("Asia/Seoul").notNull(),
    isSelected: boolean("is_selected").default(true).notNull(),
    isPrimary: boolean("is_primary").default(false).notNull(),
    syncToken: text("sync_token"),
    syncState: syncStateEnum("sync_state").default("pending").notNull(),
    syncError: text("sync_error"),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    lastFullSyncAt: timestamp("last_full_sync_at", { withTimezone: true }),
    permissionLostAt: timestamp("permission_lost_at", { withTimezone: true }),
    operationLeaseToken: uuid("operation_lease_token"),
    operationLeaseUntil: timestamp("operation_lease_until", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("external_calendars_google_unique").on(
      table.userId,
      table.googleCalendarId,
    ),
    index("external_calendars_user_selected_idx").on(table.userId, table.isSelected),
  ],
);

export const externalEvents = pgTable(
  "external_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    externalCalendarId: uuid("external_calendar_id")
      .notNull()
      .references(() => externalCalendars.id, { onDelete: "cascade" }),
    googleEventId: text("google_event_id").notNull(),
    etag: text("etag"),
    iCalUid: text("ical_uid"),
    recurringEventId: text("recurring_event_id"),
    originalStartAt: timestamp("original_start_at", { withTimezone: true }),
    title: text("title").default("(제목 없음)").notNull(),
    description: text("description"),
    location: text("location"),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    allDay: boolean("all_day").default(false).notNull(),
    startDate: date("start_date"),
    endDate: date("end_date"),
    timeZone: text("time_zone").default("Asia/Seoul").notNull(),
    googleStatus: text("google_status").default("confirmed").notNull(),
    transparency: text("transparency").default("opaque").notNull(),
    selfResponseStatus: text("self_response_status"),
    hangoutLink: text("hangout_link"),
    attendees: jsonb("attendees").$type<
      Array<{
        email: string | null;
        displayName: string | null;
        self: boolean;
        organizer: boolean;
        responseStatus: string | null;
      }>
    >(),
    htmlLink: text("html_link"),
    remoteSnapshot: jsonb("remote_snapshot").$type<Record<string, unknown>>(),
    recoveryRequired: boolean("recovery_required").default(false).notNull(),
    syncState: syncStateEnum("sync_state").default("synced").notNull(),
    syncError: text("sync_error"),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("external_events_google_unique").on(
      table.externalCalendarId,
      table.googleEventId,
    ),
    index("external_events_user_start_idx")
      .on(table.userId, table.startsAt, table.endsAt)
      .where(sql`${table.deletedAt} is null`),
    index("external_events_calendar_start_idx")
      .on(table.externalCalendarId, table.startsAt, table.endsAt)
      .where(sql`${table.deletedAt} is null`),
  ],
);

export const timeBlocks = pgTable(
  "time_blocks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    externalCalendarId: uuid("external_calendar_id").references(() => externalCalendars.id, {
      onDelete: "set null",
    }),
    externalEventId: uuid("external_event_id").references(() => externalEvents.id, {
      onDelete: "set null",
    }),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    timeZone: text("time_zone").default("Asia/Seoul").notNull(),
    syncState: syncStateEnum("sync_state").default("pending").notNull(),
    syncError: text("sync_error"),
    ...timestamps,
  },
  (table) => [
    index("time_blocks_user_start_idx").on(table.userId, table.startsAt),
    index("time_blocks_task_idx").on(table.taskId),
  ],
);

export const calendarSyncChannels = pgTable(
  "calendar_sync_channels",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    externalCalendarId: uuid("external_calendar_id")
      .notNull()
      .references(() => externalCalendars.id, { onDelete: "cascade" }),
    channelId: text("channel_id").notNull(),
    resourceId: text("resource_id").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    stoppedAt: timestamp("stopped_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("calendar_sync_channels_channel_unique").on(table.channelId),
    index("calendar_sync_channels_expiry_idx").on(table.expiresAt),
  ],
);

export const calendarMutationQueue = pgTable(
  "calendar_mutation_queue",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    externalCalendarId: uuid("external_calendar_id")
      .notNull()
      .references(() => externalCalendars.id, { onDelete: "cascade" }),
    externalEventId: uuid("external_event_id").references(() => externalEvents.id, {
      onDelete: "set null",
    }),
    operation: text("operation").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    processingToken: uuid("processing_token"),
    rollbackBlocks: jsonb("rollback_blocks").$type<Array<Record<string, unknown>>>(),
    expectedEtag: text("expected_etag"),
    status: text("status").default("pending").notNull(),
    processingStartedAt: timestamp("processing_started_at", { withTimezone: true }),
    attempts: integer("attempts").default(0).notNull(),
    availableAt: timestamp("available_at", { withTimezone: true }).defaultNow().notNull(),
    lastError: text("last_error"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [index("calendar_mutation_queue_due_idx").on(table.status, table.availableAt)],
);

export const taskCreationRequests = pgTable("task_creation_requests", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  clientRequestId: uuid("client_request_id").notNull(),
  inputHash: text("input_hash").notNull(),
  taskId: uuid("task_id").references(() => tasks.id, { onDelete: "set null" }),
  result: jsonb("result").$type<{ id: string; title: string }>(),
  ...timestamps,
}, (table) => [uniqueIndex("task_creation_requests_user_key_unique").on(table.userId, table.clientRequestId)]);

export const goals = pgTable("goals", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  description: text("description"),
  areaId: uuid("area_id").references(() => areas.id, { onDelete: "set null" }),
  dueOn: date("due_on"),
  progressPercent: integer("progress_percent").default(0).notNull(),
  status: text("status").default("active").notNull(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  ...timestamps,
}, (table) => [
  index("goals_user_status_idx").on(table.userId, table.status),
  check("goals_progress_check", sql`${table.progressPercent} between 0 and 100`),
  check("goals_status_check", sql`${table.status} in ('active', 'completed', 'archived')`),
]);

export const goalProjects = pgTable("goal_projects", {
  goalId: uuid("goal_id").notNull().references(() => goals.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
}, (table) => [primaryKey({ columns: [table.goalId, table.projectId] })]);

export const habits = pgTable("habits", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  seriesId: uuid("series_id").notNull().references(() => taskSeries.id, { onDelete: "cascade" }),
  goalId: uuid("goal_id").references(() => goals.id, { onDelete: "set null" }),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  ...timestamps,
}, (table) => [uniqueIndex("habits_series_unique").on(table.seriesId), index("habits_user_idx").on(table.userId)]);

export const habitTargets = pgTable("habit_targets", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  habitId: uuid("habit_id").notNull().references(() => habits.id, { onDelete: "cascade" }),
  weekStart: date("week_start").notNull(),
  targetDays: integer("target_days").notNull(),
  ...timestamps,
}, (table) => [uniqueIndex("habit_targets_week_unique").on(table.habitId, table.weekStart), check("habit_targets_days_check", sql`${table.targetDays} between 1 and 7`)]);

export const planningApplications = pgTable("planning_applications", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  requestId: uuid("request_id").notNull(),
  inputHash: text("input_hash").notNull(),
  result: jsonb("result").$type<{ timeBlockIds: string[] }>().notNull(),
  ...timestamps,
}, (table) => [uniqueIndex("planning_applications_user_key_unique").on(table.userId, table.requestId)]);

export const creditCards = pgTable(
  "credit_cards",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    catalogCardId: text("catalog_card_id"),
    importAccounts: text("import_accounts").array().notNull().default(sql`'{}'::text[]`),
    monthlyTargetAmount: integer("monthly_target_amount"),
    statementClosingDay: integer("statement_closing_day").notNull(),
    paymentDay: integer("payment_day").notNull(),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("credit_cards_user_name_unique").on(table.userId, table.name),
    uniqueIndex("credit_cards_user_catalog_unique").on(table.userId, table.catalogCardId),
    index("credit_cards_user_idx").on(table.userId),
    check(
      "credit_cards_catalog_card_id_check",
      sql`${table.catalogCardId} in ('hyundai-z-work-edition2', 'hyundai-smilecard-edition2', 'hyundai-nexon', 'hyundai-naver', 'hyundai-zero-edition2-discount')`,
    ),
    check(
      "credit_cards_statement_closing_day_check",
      sql`${table.statementClosingDay} between 1 and 31`,
    ),
    check("credit_cards_payment_day_check", sql`${table.paymentDay} between 1 and 31`),
    check("credit_cards_monthly_target_amount_check", sql`${table.monthlyTargetAmount} >= 0`),
  ],
);

export const ledgerEntries = pgTable(
  "ledger_entries",
  {
    id: text("id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    amount: integer("amount").notNull(),
    kind: text("kind").notNull(),
    cadence: text("cadence").notNull(),
    category: text("category").notNull(),
    date: date("date").notNull(),
    repeat: text("repeat").notNull(),
    occurrenceDay: integer("occurrence_day"),
    endDate: date("end_date"),
    account: text("account").notNull(),
    memo: text("memo"),
    settled: boolean("settled").default(false).notNull(),
    paymentMethod: text("payment_method"),
    cardPaymentDay: integer("card_payment_day"),
    creditCardId: uuid("credit_card_id").references(() => creditCards.id, {
      onDelete: "no action",
    }),
    aggregationStatus: text("aggregation_status"),
    source: text("source"),
    sourceKey: text("source_key"),
    fingerprint: text("fingerprint"),
    duplicateKey: text("duplicate_key"),
    merchantKey: text("merchant_key"),
    canonicalMerchant: text("canonical_merchant"),
    classificationSource: text("classification_source").default("legacy").notNull(),
    classificationRuleId: text("classification_rule_id"),
    classificationConfidence: integer("classification_confidence"),
    sourceFileName: text("source_file_name"),
    syncedAt: timestamp("synced_at", { withTimezone: true }),
    installment: jsonb("installment").$type<Record<string, unknown>>(),
    loan: jsonb("loan").$type<Record<string, unknown>>(),
    recurringEntryId: text("recurring_entry_id"),
    recurringOccurrenceDate: date("recurring_occurrence_date"),
    recurringDecision: text("recurring_decision").$type<"matched" | "separate">(),
    skippedOccurrenceDates: jsonb("skipped_occurrence_dates").$type<string[]>().default([]).notNull(),
    ...timestamps,
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.id] }),
    uniqueIndex("ledger_entries_source_key_unique")
      .on(table.userId, table.sourceKey)
      .where(sql`${table.sourceKey} is not null`),
    index("ledger_entries_user_date_idx").on(table.userId, table.date),
    index("ledger_entries_user_fingerprint_idx").on(table.userId, table.fingerprint),
    index("ledger_entries_user_duplicate_key_idx").on(table.userId, table.duplicateKey),
    index("ledger_entries_user_merchant_key_idx").on(table.userId, table.merchantKey),
    index("ledger_entries_credit_card_idx").on(table.userId, table.creditCardId),
    uniqueIndex("ledger_entries_recurring_match_unique")
      .on(table.userId, table.recurringEntryId, table.recurringOccurrenceDate)
      .where(sql`${table.recurringDecision} = 'matched'`),
    check("ledger_entries_recurring_link_check", sql`
      (${table.recurringEntryId} is null and ${table.recurringOccurrenceDate} is null and ${table.recurringDecision} is null)
      or (${table.recurringEntryId} is not null and ${table.recurringEntryId} <> ${table.id}
        and ${table.recurringOccurrenceDate} is not null and ${table.recurringDecision} is not null
        and ${table.recurringDecision} in ('matched', 'separate')
        and ${table.repeat} = 'none')
    `),
    check(
      "ledger_entries_card_payment_day_check",
      sql`${table.cardPaymentDay} is null or ${table.cardPaymentDay} between 1 and 31`,
    ),
  ],
);

export const ledgerSettings = pgTable(
  "ledger_settings",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    value: jsonb("value").notNull(),
    ...timestamps,
  },
  (table) => [primaryKey({ columns: [table.userId, table.key] })],
);

export const cardSyncs = pgTable(
  "card_syncs",
  {
    id: text("id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    source: text("source").notNull(),
    syncedAt: timestamp("synced_at", { withTimezone: true }).notNull(),
    fileName: text("file_name").notNull(),
    statementName: text("statement_name").notNull(),
    importedCount: integer("imported_count").notNull(),
    skippedCount: integer("skipped_count").notNull(),
    suspectedDuplicateCount: integer("suspected_duplicate_count").default(0).notNull(),
    reconciledCount: integer("reconciled_count").default(0).notNull(),
    pendingReconciliationCount: integer("pending_reconciliation_count").default(0).notNull(),
    ignoredCount: integer("ignored_count").default(0).notNull(),
    latestApprovedDate: date("latest_approved_date"),
    fileHash: text("file_hash"),
    parserVersion: text("parser_version"),
    ...timestamps,
  },
  (table) => [primaryKey({ columns: [table.userId, table.id] })],
);

export const ledgerImportTombstones = pgTable(
  "ledger_import_tombstones",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    source: text("source").notNull(),
    sourceKey: text("source_key"),
    fingerprint: text("fingerprint"),
    originalEntryId: text("original_entry_id"),
    title: text("title").notNull(),
    amount: integer("amount").notNull(),
    date: date("date").notNull(),
    reason: text("reason").notNull(),
    reconciliationStatus: text("reconciliation_status"),
    note: text("note"),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("ledger_import_tombstones_source_key_unique")
      .on(table.userId, table.source, table.sourceKey)
      .where(sql`${table.sourceKey} is not null`),
    index("ledger_import_tombstones_fingerprint_idx").on(
      table.userId,
      table.source,
      table.fingerprint,
    ),
    index("ledger_import_tombstones_user_created_idx").on(table.userId, table.createdAt),
  ],
);

export const ledgerDuplicateCandidates = pgTable(
  "ledger_duplicate_candidates",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    existingEntryId: text("existing_entry_id").notNull(),
    candidateEntryId: text("candidate_entry_id").notNull(),
    duplicateKey: text("duplicate_key").notNull(),
    similarity: integer("similarity").default(100).notNull(),
    reason: text("reason").notNull(),
    status: text("status").default("pending").notNull(),
    candidateAggregationStatus: text("candidate_aggregation_status").notNull(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("ledger_duplicate_candidates_pair_unique").on(
      table.userId,
      table.existingEntryId,
      table.candidateEntryId,
    ),
    index("ledger_duplicate_candidates_user_status_idx").on(table.userId, table.status),
    index("ledger_duplicate_candidates_user_key_idx").on(table.userId, table.duplicateKey),
  ],
);

export const ledgerClassificationHistory = pgTable(
  "ledger_classification_history",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    entryId: text("entry_id").notNull(),
    merchantKey: text("merchant_key"),
    beforeValue: jsonb("before_value").$type<Record<string, unknown>>().notNull(),
    afterValue: jsonb("after_value").$type<Record<string, unknown>>().notNull(),
    reason: text("reason").notNull(),
    ruleId: text("rule_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("ledger_classification_history_user_entry_idx").on(table.userId, table.entryId),
    index("ledger_classification_history_user_merchant_idx").on(
      table.userId,
      table.merchantKey,
      table.createdAt,
    ),
  ],
);

export const availableItems = pgTable(
  "available_items",
  {
    id: text("id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: date("date"),
    name: text("name").notNull(),
    amount: integer("amount").notNull(),
    kind: text("kind"),
    paymentMethod: text("payment_method"),
    cardPaymentDay: integer("card_payment_day"),
    creditCardId: uuid("credit_card_id").references(() => creditCards.id, {
      onDelete: "no action",
    }),
    memo: text("memo"),
    status: text("status").$type<"planned" | "linked" | "cancelled">().default("planned").notNull(),
    linkedEntryId: text("linked_entry_id"),
    position: integer("position").default(0).notNull(),
    ...timestamps,
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.id] }),
    index("available_items_user_position_idx").on(table.userId, table.position),
    index("available_items_credit_card_idx").on(table.userId, table.creditCardId),
    foreignKey({ columns: [table.userId, table.linkedEntryId], foreignColumns: [ledgerEntries.userId, ledgerEntries.id], name: "available_items_linked_entry_fk" }).onDelete("restrict"),
    check("available_items_status_check", sql`(${table.status} in ('planned', 'cancelled') and ${table.linkedEntryId} is null) or (${table.status} = 'linked' and ${table.linkedEntryId} is not null)`),
    uniqueIndex("available_items_linked_entry_unique").on(table.userId, table.linkedEntryId).where(sql`${table.linkedEntryId} is not null`),
    check(
      "available_items_card_payment_day_check",
      sql`${table.cardPaymentDay} is null or ${table.cardPaymentDay} between 1 and 31`,
    ),
  ],
);

export const games = pgTable(
  "games",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    icon: text("icon"),
    iconAssetId: uuid("icon_asset_id"),
    description: text("description"),
    coverAssetId: uuid("cover_asset_id"),
    coverPosition: integer("cover_position").default(50).notNull(),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().default({}).notNull(),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [uniqueIndex("games_user_slug_unique").on(table.userId, table.slug)],
);

export const documents = pgTable(
  "documents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    gameId: uuid("game_id").references(() => games.id, { onDelete: "set null" }),
    parentId: uuid("parent_id").references((): AnyPgColumn => documents.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull(),
    slug: text("slug").notNull(),
    position: integer("position").default(0).notNull(),
    icon: text("icon"),
    iconAssetId: uuid("icon_asset_id"),
    coverAssetId: uuid("cover_asset_id"),
    coverPosition: integer("cover_position").default(50).notNull(),
    isHome: boolean("is_home").default(false).notNull(),
    status: knowledgeDocumentStatusEnum("status").default("draft").notNull(),
    body: jsonb("body").$type<Record<string, unknown>>().default({}).notNull(),
    plainText: text("plain_text").default("").notNull(),
    sourceUrl: text("source_url"),
    sourceType: text("source_type"),
    sourceUpdatedAt: timestamp("source_updated_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("documents_user_slug_unique").on(table.userId, table.slug),
    uniqueIndex("documents_game_home_unique")
      .on(table.gameId)
      .where(sql`${table.isHome} = true and ${table.gameId} is not null`),
    index("documents_game_idx").on(table.gameId),
    index("documents_user_recent_active_idx")
      .on(table.userId, table.updatedAt.desc().nullsFirst(), table.id.asc())
      .where(sql`${table.deletedAt} is null`),
    index("documents_user_parent_position_idx").on(
      table.userId,
      table.parentId,
      table.position,
    ),
  ],
);

export const knowledgeFavorites = pgTable(
  "knowledge_favorites",
  {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    documentId: uuid("document_id").notNull().references(() => documents.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.documentId] })],
);

export const knowledgeLinks = pgTable(
  "knowledge_links",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    documentId: uuid("document_id").notNull().references(() => documents.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "cascade" }),
    lessonSlug: text("lesson_slug"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check("knowledge_links_target_check", sql`(${table.projectId} is not null and ${table.lessonSlug} is null) or (${table.projectId} is null and ${table.lessonSlug} is not null)`),
    uniqueIndex("knowledge_links_project_unique").on(table.userId, table.documentId, table.projectId).where(sql`${table.projectId} is not null`),
    uniqueIndex("knowledge_links_lesson_unique").on(table.userId, table.documentId, table.lessonSlug).where(sql`${table.lessonSlug} is not null`),
  ],
);

export const collections = pgTable(
  "collections",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    gameId: uuid("game_id").references(() => games.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    schema: jsonb("schema").$type<Record<string, unknown>>().default({}).notNull(),
    ...timestamps,
  },
  (table) => [index("collections_game_idx").on(table.gameId)],
);

export const collectionRecords = pgTable(
  "collection_records",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    collectionId: uuid("collection_id")
      .notNull()
      .references(() => collections.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    values: jsonb("values").$type<Record<string, unknown>>().default({}).notNull(),
    position: integer("position").default(0).notNull(),
    sourceId: text("source_id"),
    ...timestamps,
  },
  (table) => [
    index("collection_records_collection_idx").on(table.collectionId, table.position),
    uniqueIndex("collection_records_source_unique")
      .on(table.collectionId, table.sourceId)
      .where(sql`${table.sourceId} is not null`),
  ],
);

export const notionImports = pgTable(
  "notion_imports",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sourcePageId: text("source_page_id").notNull(),
    sourceUrl: text("source_url").notNull(),
    title: text("title").notNull(),
    status: notionImportStatusEnum("status").default("preview").notNull(),
    preview: jsonb("preview").$type<Record<string, unknown>>().notNull(),
    result: jsonb("result").$type<Record<string, unknown>>(),
    error: text("error"),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [index("notion_imports_user_status_idx").on(table.userId, table.status)],
);

export const blobAssets = pgTable(
  "blob_assets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    pathname: text("pathname").notNull(),
    contentType: text("content_type").notNull(),
    size: integer("size").notNull(),
    sourceUrl: text("source_url"),
    downloadUrl: text("download_url").notNull(),
    ...timestamps,
  },
  (table) => [uniqueIndex("blob_assets_path_unique").on(table.pathname)],
);

export const customEmojis = pgTable(
  "custom_emojis",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    assetId: uuid("asset_id")
      .notNull()
      .references(() => blobAssets.id, { onDelete: "cascade" }),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("custom_emojis_user_name_unique").on(table.userId, table.name),
    uniqueIndex("custom_emojis_asset_unique").on(table.assetId),
  ],
);

export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    userAgent: text("user_agent"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [uniqueIndex("push_subscriptions_endpoint_unique").on(table.userId, table.endpoint)],
);

export const notificationDeliveries = pgTable(
  "notification_deliveries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    dedupeKey: text("dedupe_key").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).defaultNow().notNull(),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("notification_deliveries_dedupe_unique").on(table.userId, table.dedupeKey),
  ],
);

export const notificationPreferences = pgTable(
  "notification_preferences",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: notificationPreferenceKindEnum("kind").notNull(),
    enabled: boolean("enabled").default(true).notNull(),
    localTime: text("local_time"),
    leadMinutes: integer("lead_minutes"),
    ...timestamps,
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.kind] }),
    check(
      "notification_preferences_settings_check",
      sql`(
        (${table.kind}::text in ('today_digest', 'task_due', 'project_review') and ${table.localTime} is not null and ${table.leadMinutes} is null)
        or
        (${table.kind} = 'time_block_reminder' and ${table.localTime} is null and ${table.leadMinutes} in (5, 10, 15, 30, 60))
      )`,
    ),
    check(
      "notification_preferences_local_time_check",
      sql`${table.localTime} is null or ${table.localTime} ~ '^([01][0-9]|2[0-3]):[0-5][05]$'`,
    ),
  ],
);

export const todayDigestSchedules = pgTable(
  "today_digest_schedules",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    localTime: text("local_time").notNull(),
    enabled: boolean("enabled").default(true).notNull(),
    onlyIfUnacknowledged: boolean("only_if_unacknowledged").default(false).notNull(),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("today_digest_schedules_user_time_unique").on(
      table.userId,
      table.localTime,
    ),
    index("today_digest_schedules_user_enabled_idx").on(
      table.userId,
      table.enabled,
      table.localTime,
    ),
    check(
      "today_digest_schedules_local_time_check",
      sql`${table.localTime} ~ '^([01][0-9]|2[0-3]):[0-5][05]$'`,
    ),
  ],
);

export const todayDigestAcknowledgements = pgTable(
  "today_digest_acknowledgements",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    localDate: date("local_date").notNull(),
    acknowledgedAt: timestamp("acknowledged_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.localDate] })],
);

export const notificationJobs = pgTable(
  "notification_jobs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: notificationKindEnum("kind").notNull(),
    scheduleKey: text("schedule_key").notNull(),
    sourceType: text("source_type").notNull(),
    sourceId: uuid("source_id"),
    revision: integer("revision").default(1).notNull(),
    status: notificationJobStatusEnum("status").default("pending").notNull(),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    availableAt: timestamp("available_at", { withTimezone: true }).notNull(),
    attempts: integer("attempts").default(0).notNull(),
    leaseToken: uuid("lease_token"),
    leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true }),
    lastErrorCode: text("last_error_code"),
    lastErrorMessage: text("last_error_message"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("notification_jobs_user_schedule_unique").on(
      table.userId,
      table.scheduleKey,
    ),
    index("notification_jobs_due_idx").on(
      table.status,
      table.availableAt,
      table.scheduledAt,
    ),
    index("notification_jobs_lease_idx").on(table.status, table.leaseExpiresAt),
    index("notification_jobs_user_status_idx").on(
      table.userId,
      table.status,
      table.scheduledAt,
    ),
    check("notification_jobs_revision_check", sql`${table.revision} > 0`),
    check("notification_jobs_attempts_check", sql`${table.attempts} >= 0`),
    check("notification_jobs_expiry_check", sql`${table.expiresAt} > ${table.scheduledAt}`),
    check(
      "notification_jobs_source_check",
      sql`(
        (${table.kind} = 'time_block_reminder' and ${table.sourceType} = 'time_block' and ${table.sourceId} is not null)
        or
        (${table.kind} = 'today_digest' and ${table.sourceType} = 'today_digest')
        or
        (${table.kind}::text = 'task_due' and ${table.sourceType} = 'task' and ${table.sourceId} is not null)
        or
        (${table.kind}::text = 'project_review' and ${table.sourceType} = 'project' and ${table.sourceId} is not null)
        or
        (${table.kind} = 'test' and ${table.sourceType} = 'test' and ${table.sourceId} is null)
      )`,
    ),
    check(
      "notification_jobs_lease_check",
      sql`(
        (${table.status} = 'processing' and ${table.leaseToken} is not null and ${table.leaseExpiresAt} is not null)
        or
        (${table.status} <> 'processing' and ${table.leaseToken} is null and ${table.leaseExpiresAt} is null)
      )`,
    ),
  ],
);

export const notificationJobDeliveries = pgTable(
  "notification_job_deliveries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    jobId: uuid("job_id")
      .notNull()
      .references(() => notificationJobs.id, { onDelete: "cascade" }),
    jobRevision: integer("job_revision").notNull(),
    subscriptionId: uuid("subscription_id").references(() => pushSubscriptions.id, {
      onDelete: "set null",
    }),
    endpointHash: text("endpoint_hash").notNull(),
    status: notificationDeliveryStatusEnum("status").default("pending").notNull(),
    attempts: integer("attempts").default(0).notNull(),
    availableAt: timestamp("available_at", { withTimezone: true }).notNull(),
    lastErrorCode: text("last_error_code"),
    lastErrorMessage: text("last_error_message"),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("notification_job_deliveries_endpoint_unique").on(
      table.jobId,
      table.jobRevision,
      table.endpointHash,
    ),
    index("notification_job_deliveries_due_idx").on(table.status, table.availableAt),
    index("notification_job_deliveries_job_idx").on(table.jobId, table.jobRevision),
    check("notification_job_deliveries_revision_check", sql`${table.jobRevision} > 0`),
    check("notification_job_deliveries_attempts_check", sql`${table.attempts} >= 0`),
  ],
);

export const workerHeartbeats = pgTable(
  "worker_heartbeats",
  {
    instanceId: text("instance_id").primaryKey(),
    mode: notificationWorkerModeEnum("mode").notNull(),
    sourceRevision: text("source_revision").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
    lastScanAt: timestamp("last_scan_at", { withTimezone: true }),
    nextScanAt: timestamp("next_scan_at", { withTimezone: true }),
    lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
    lastErrorAt: timestamp("last_error_at", { withTimezone: true }),
    lastErrorCode: text("last_error_code"),
    ...timestamps,
  },
  (table) => [index("worker_heartbeats_updated_idx").on(table.updatedAt)],
);

export const notificationDispatchControl = pgTable("notification_dispatch_control", {
  id: text("id").default("notifications").primaryKey(),
  owner: notificationDispatchOwnerEnum("owner").default("legacy").notNull(),
  updatedBy: text("updated_by").notNull(),
  ...timestamps,
});

export const backups = pgTable(
  "backups",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    pathname: text("pathname").notNull(),
    sha256: text("sha256").notNull(),
    byteLength: integer("byte_length").notNull(),
    recordCounts: jsonb("record_counts").$type<Record<string, number>>().notNull(),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [index("backups_user_created_idx").on(table.userId, table.createdAt)],
);

export const sideProjects = pgTable(
  "side_projects",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    url: text("url"),
    healthUrl: text("health_url"),
    kind: text("kind").default("link").notNull(),
    isLocalOnly: boolean("is_local_only").default(false).notNull(),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().default({}).notNull(),
    ...timestamps,
  },
  (table) => [uniqueIndex("side_projects_user_slug_unique").on(table.userId, table.slug)],
);

export type User = typeof users.$inferSelect;
export type Task = typeof tasks.$inferSelect;
export type Project = typeof projects.$inferSelect;
export type WeeklyReview = typeof weeklyReviews.$inferSelect;
export type ExternalCalendar = typeof externalCalendars.$inferSelect;
export type ExternalEvent = typeof externalEvents.$inferSelect;
export type NotificationPreference = typeof notificationPreferences.$inferSelect;
export type TodayDigestSchedule = typeof todayDigestSchedules.$inferSelect;
export type TodayDigestAcknowledgement =
  typeof todayDigestAcknowledgements.$inferSelect;
export type NotificationJob = typeof notificationJobs.$inferSelect;
export type NotificationJobDelivery = typeof notificationJobDeliveries.$inferSelect;
export type WorkerHeartbeat = typeof workerHeartbeats.$inferSelect;
export type NotificationDispatchControl = typeof notificationDispatchControl.$inferSelect;

export type TaskSeriesTemplateNode = {
  title: string;
  notes: string | null;
  status: "inbox" | "active" | "waiting" | "someday";
  areaId: string | null;
  projectId: string | null;
  tagIds: string[];
  priority: number;
  durationMinutes: number | null;
  waitingFor: string | null;
  dueOffsetDays: number | null;
  children: TaskSeriesTemplateNode[];
};

// Learning is namespaced within the Life OS database; profile IDs are Life user UUIDs.
export const learningLessonStatusEnum = pgEnum("learning_lesson_status", [
  "not_started",
  "in_progress",
  "completed",
  "skipped",
]);

export const learningAssignmentStatusEnum = pgEnum("learning_assignment_status", [
  "assigned",
  "in_progress",
  "submitted",
  "needs_revision",
  "verified",
]);

export const learningAssignmentSourceEnum = pgEnum("learning_assignment_source", [
  "template",
  "ai",
]);

export const learningAiRunPurposeEnum = pgEnum("learning_ai_run_purpose", [
  "assignment",
  "hint",
  "feedback",
]);

export const learningAiRunStatusEnum = pgEnum("learning_ai_run_status", [
  "started",
  "succeeded",
  "failed",
  "fallback",
]);

export const learningCodingTestResultEnum = pgEnum("learning_coding_test_result", [
  "attempted",
  "review_needed",
  "solved",
]);

export const learningGlossaryRecallResultEnum = pgEnum("learning_glossary_recall_result", [
  "again",
  "recalled",
]);

export const learningProfiles = pgTable(
  "learning_profiles",
  {
    id: uuid("id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    legacySourceUserId: text("legacy_source_user_id"),
    displayName: text("display_name").notNull().default("Owner"),
    primaryCurriculumId: text("primary_curriculum_id").notNull().default("frontend-career"),
    weeklyGoalMinutes: integer("weekly_goal_minutes").notNull().default(900),
    dailyAiLimit: integer("daily_ai_limit").notNull().default(20),
    onboardingCompletedAt: timestamp("onboarding_completed_at", {
      withTimezone: true,
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("learning_profile_legacy_source_user_uidx").on(table.legacySourceUserId)],
);

export const learningDiagnosticAttempts = pgTable(
  "learning_diagnostic_attempts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => learningProfiles.id, { onDelete: "cascade" }),
    scores: jsonb("scores").$type<Record<string, number>>().notNull(),
    recommendedModuleId: text("recommended_module_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("learning_diagnostic_user_created_idx").on(table.userId, table.createdAt)],
);

export const learningLessonProgress = pgTable(
  "learning_lesson_progress",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => learningProfiles.id, { onDelete: "cascade" }),
    lessonId: text("lesson_id").notNull(),
    status: learningLessonStatusEnum("status").notNull().default("not_started"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    reviewDueAt: timestamp("review_due_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("learning_lesson_progress_user_lesson_uidx").on(table.userId, table.lessonId),
    index("learning_lesson_progress_user_status_idx").on(table.userId, table.status),
  ],
);

export const learningLessonCheckAttempts = pgTable(
  "learning_lesson_check_attempts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => learningProfiles.id, { onDelete: "cascade" }),
    lessonId: text("lesson_id").notNull(),
    answers: jsonb("answers").$type<Record<string, string>>().notNull(),
    score: integer("score").notNull(),
    passed: boolean("passed").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("learning_lesson_check_user_lesson_created_idx").on(
      table.userId,
      table.lessonId,
      table.createdAt,
    ),
    index("learning_lesson_check_user_passed_idx").on(table.userId, table.passed),
  ],
);

export const learningAssignmentInstances = pgTable(
  "learning_assignment_instances",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => learningProfiles.id, { onDelete: "cascade" }),
    templateId: text("template_id"),
    lessonId: text("lesson_id").notNull(),
    source: learningAssignmentSourceEnum("source").notNull(),
    difficulty: text("difficulty").notNull(),
    spec: jsonb("spec").$type<LearningAssignmentSpec>().notNull(),
    status: learningAssignmentStatusEnum("status").notNull().default("assigned"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("learning_assignment_user_template_uidx").on(table.userId, table.templateId),
    index("learning_assignment_user_lesson_idx").on(table.userId, table.lessonId),
    index("learning_assignment_user_status_idx").on(table.userId, table.status),
  ],
);

export const learningSubmissions = pgTable(
  "learning_submissions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    assignmentInstanceId: uuid("assignment_instance_id")
      .notNull()
      .references(() => learningAssignmentInstances.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => learningProfiles.id, { onDelete: "cascade" }),
    idempotencyKey: uuid("idempotency_key").notNull().defaultRandom(),
    repositoryUrl: text("repository_url"),
    commitUrl: text("commit_url"),
    pullRequestUrl: text("pull_request_url"),
    implementationSummary: text("implementation_summary").notNull(),
    codeExcerpt: text("code_excerpt"),
    testEvidence: text("test_evidence").notNull(),
    reflection: text("reflection").notNull(),
    criteriaChecks: jsonb("criteria_checks").$type<string[]>().notNull(),
    aiFeedback: jsonb("ai_feedback").$type<LearningFeedbackReport>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("learning_submission_user_assignment_request_uidx").on(
      table.userId,
      table.assignmentInstanceId,
      table.idempotencyKey,
    ),
    index("learning_submission_assignment_created_idx").on(
      table.assignmentInstanceId,
      table.createdAt,
    ),
    index("learning_submission_user_created_idx").on(table.userId, table.createdAt),
  ],
);

export const learningStudySessions = pgTable(
  "learning_study_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => learningProfiles.id, { onDelete: "cascade" }),
    lessonId: text("lesson_id"),
    activityType: text("activity_type").notNull(),
    durationMinutes: integer("duration_minutes").notNull(),
    note: text("note"),
    source: text("source").$type<"manual" | "coding_test">().default("manual").notNull(),
    studiedOn: date("studied_on", { mode: "string" }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("learning_study_session_user_date_idx").on(table.userId, table.studiedOn),
    check("learning_study_session_source_check", sql`${table.source} in ('manual', 'coding_test')`),
  ],
);

export const learningCodingTestAttempts = pgTable(
  "learning_coding_test_attempts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => learningProfiles.id, { onDelete: "cascade" }),
    unitId: text("unit_id").notNull(),
    problemId: text("problem_id").notNull(),
    idempotencyKey: uuid("idempotency_key").notNull(),
    result: learningCodingTestResultEnum("result").notNull(),
    language: text("language").notNull(),
    durationMinutes: integer("duration_minutes").notNull(),
    solutionUrl: text("solution_url"),
    approach: text("approach").notNull(),
    timeComplexity: text("time_complexity").notNull(),
    spaceComplexity: text("space_complexity").notNull(),
    testEvidence: text("test_evidence").notNull(),
    reflection: text("reflection").notNull(),
    reviewStage: integer("review_stage").notNull().default(0),
    reviewDueAt: timestamp("review_due_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      "learning_coding_test_attempt_duration_check",
      sql`${table.durationMinutes} between 1 and 720`,
    ),
    check(
      "learning_coding_test_attempt_review_stage_check",
      sql`${table.reviewStage} between 0 and 3`,
    ),
    index("learning_coding_test_attempt_user_problem_created_idx").on(
      table.userId,
      table.problemId,
      table.createdAt,
    ),
    uniqueIndex("learning_coding_test_attempt_user_request_uidx").on(
      table.userId,
      table.idempotencyKey,
    ),
    index("learning_coding_test_attempt_user_result_idx").on(table.userId, table.result),
    index("learning_coding_test_attempt_user_review_idx").on(table.userId, table.reviewDueAt),
  ],
);

export const learningWeeklyReviews = pgTable(
  "learning_weekly_reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => learningProfiles.id, { onDelete: "cascade" }),
    weekStart: date("week_start", { mode: "string" }).notNull(),
    wins: text("wins").notNull(),
    blockers: text("blockers").notNull(),
    nextPlan: text("next_plan").notNull(),
    energyScore: integer("energy_score").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("learning_weekly_review_user_week_uidx").on(table.userId, table.weekStart),
  ],
);

export const learningAiRuns = pgTable(
  "learning_ai_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => learningProfiles.id, { onDelete: "cascade" }),
    purpose: learningAiRunPurposeEnum("purpose").notNull(),
    modelId: text("model_id").notNull(),
    promptVersion: text("prompt_version").notNull(),
    status: learningAiRunStatusEnum("status").notNull(),
    countsTowardLimit: boolean("counts_toward_limit").notNull().default(true),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    latencyMs: integer("latency_ms").notNull(),
    errorCode: text("error_code"),
    responseJson: jsonb("response_json").$type<unknown>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("learning_ai_run_user_created_idx").on(table.userId, table.createdAt)],
);

export const learningCareerStories = pgTable(
  "learning_career_stories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => learningProfiles.id, { onDelete: "cascade" }),
    promptId: text("prompt_id").notNull(),
    situation: text("situation").notNull(),
    alternatives: text("alternatives").notNull(),
    decision: text("decision").notNull(),
    evidence: text("evidence").notNull(),
    outcome: text("outcome").notNull(),
    remainingRisk: text("remaining_risk").notNull(),
    sourceNote: text("source_note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("learning_career_story_user_prompt_uidx").on(table.userId, table.promptId),
    index("learning_career_story_user_updated_idx").on(table.userId, table.updatedAt),
  ],
);

export const learningGlossaryReviews = pgTable(
  "learning_glossary_reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => learningProfiles.id, { onDelete: "cascade" }),
    termId: text("term_id").notNull(),
    lastResult: learningGlossaryRecallResultEnum("last_result").notNull(),
    reviewStage: integer("review_stage").notNull().default(0),
    reviewDueAt: timestamp("review_due_at", { withTimezone: true }).notNull(),
    recalledCount: integer("recalled_count").notNull().default(0),
    attemptCount: integer("attempt_count").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("learning_glossary_review_stage_check", sql`${table.reviewStage} between 0 and 4`),
    uniqueIndex("learning_glossary_review_user_term_uidx").on(table.userId, table.termId),
    index("learning_glossary_review_user_due_idx").on(table.userId, table.reviewDueAt),
  ],
);

export const learningCompetencyEvidence = pgTable(
  "learning_competency_evidence",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => learningProfiles.id, { onDelete: "cascade" }),
    competencyId: text("competency_id").notNull(),
    criteriaVersion: integer("criteria_version").notNull(),
    demonstratedDepth: integer("demonstrated_depth").notNull(),
    status: text("status").$type<"submitted" | "self_verified">().notNull(),
    evidenceSummary: text("evidence_summary").notNull(),
    evidenceUrl: text("evidence_url"),
    assessment: jsonb("assessment").$type<LearningCompetencyAssessment>(),
    evidenceFingerprint: text("evidence_fingerprint")
      .notNull()
      .default(
        sql`replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')`,
      ),
    completedAt: timestamp("completed_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      "learning_competency_evidence_criteria_version_check",
      sql`${table.criteriaVersion} >= 1`,
    ),
    check(
      "learning_competency_evidence_depth_check",
      sql`${table.demonstratedDepth} between 1 and 4`,
    ),
    check(
      "learning_competency_evidence_status_check",
      sql`${table.status} in ('submitted', 'self_verified')`,
    ),
    check(
      "learning_competency_evidence_summary_length_check",
      sql`char_length(${table.evidenceSummary}) between 20 and 2000`,
    ),
    check(
      "learning_competency_evidence_url_length_check",
      sql`${table.evidenceUrl} is null or char_length(${table.evidenceUrl}) <= 2048`,
    ),
    check(
      "learning_competency_evidence_url_protocol_check",
      sql`${table.evidenceUrl} is null or ${table.evidenceUrl} ~ '^https?://'`,
    ),
    check(
      "learning_competency_evidence_fingerprint_length_check",
      sql`char_length(${table.evidenceFingerprint}) = 64`,
    ),
    uniqueIndex("learning_competency_evidence_owner_attempt_uidx").on(
      table.userId,
      table.competencyId,
      table.criteriaVersion,
      table.status,
      table.evidenceFingerprint,
    ),
    index("learning_competency_evidence_user_competency_completed_idx").on(
      table.userId,
      table.competencyId,
      table.completedAt,
    ),
  ],
);

export const learningCurriculumConditionActivations = pgTable(
  "learning_curriculum_condition_activations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => learningProfiles.id, { onDelete: "cascade" }),
    curriculumId: text("curriculum_id").notNull(),
    requirementId: text("requirement_id").notNull(),
    activatedAt: timestamp("activated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("learning_curriculum_condition_activation_owner_requirement_uidx").on(
      table.userId,
      table.curriculumId,
      table.requirementId,
    ),
    index("learning_curriculum_condition_activation_owner_curriculum_idx").on(
      table.userId,
      table.curriculumId,
    ),
  ],
);

export const learningUsersRelations = relations(learningProfiles, ({ many }) => ({
  lessonProgress: many(learningLessonProgress),
  lessonCheckAttempts: many(learningLessonCheckAttempts),
  assignments: many(learningAssignmentInstances),
  submissions: many(learningSubmissions),
  studySessions: many(learningStudySessions),
  codingTestAttempts: many(learningCodingTestAttempts),
  reviews: many(learningWeeklyReviews),
  aiRuns: many(learningAiRuns),
  careerStories: many(learningCareerStories),
  glossaryReviews: many(learningGlossaryReviews),
  competencyEvidence: many(learningCompetencyEvidence),
  curriculumConditionActivations: many(learningCurriculumConditionActivations),
}));

export const learningCompetencyEvidenceRelations = relations(
  learningCompetencyEvidence,
  ({ one }) => ({
    user: one(learningProfiles, {
      fields: [learningCompetencyEvidence.userId],
      references: [learningProfiles.id],
    }),
  }),
);

export const learningCurriculumConditionActivationRelations = relations(
  learningCurriculumConditionActivations,
  ({ one }) => ({
    user: one(learningProfiles, {
      fields: [learningCurriculumConditionActivations.userId],
      references: [learningProfiles.id],
    }),
  }),
);

export const learningCodingTestAttemptRelations = relations(
  learningCodingTestAttempts,
  ({ one }) => ({
    user: one(learningProfiles, {
      fields: [learningCodingTestAttempts.userId],
      references: [learningProfiles.id],
    }),
  }),
);

export const learningAssignmentRelations = relations(
  learningAssignmentInstances,
  ({ one, many }) => ({
    user: one(learningProfiles, {
      fields: [learningAssignmentInstances.userId],
      references: [learningProfiles.id],
    }),
    submissions: many(learningSubmissions),
  }),
);

export const learningSubmissionRelations = relations(learningSubmissions, ({ one }) => ({
  assignment: one(learningAssignmentInstances, {
    fields: [learningSubmissions.assignmentInstanceId],
    references: [learningAssignmentInstances.id],
  }),
  user: one(learningProfiles, {
    fields: [learningSubmissions.userId],
    references: [learningProfiles.id],
  }),
}));

export const careerProfiles = pgTable("career_profiles", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  content: jsonb("content").$type<CareerProfileContent>().notNull(),
  featuredCaseIds: jsonb("featured_case_ids").$type<string[]>().default([]).notNull(),
  ...timestamps,
}, (table) => [uniqueIndex("career_profiles_user_unique").on(table.userId)]);

export const careerCases = pgTable("career_cases", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  content: jsonb("content").$type<CareerCaseContent>().notNull(),
  source: jsonb("source").$type<CareerSource>(),
  ...timestamps,
}, (table) => [index("career_cases_user_updated_idx").on(table.userId, table.updatedAt)]);

export const careerResumes = pgTable("career_resumes", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  content: jsonb("content").$type<ResumeContent>().notNull(),
  ...timestamps,
}, (table) => [index("career_resumes_user_updated_idx").on(table.userId, table.updatedAt)]);

export const careerResumeVersions = pgTable("career_resume_versions", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  resumeId: uuid("resume_id").references(() => careerResumes.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  content: jsonb("content").$type<ResumeContent>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [index("career_resume_versions_user_created_idx").on(table.userId, table.createdAt)]);

export const careerApplications = pgTable("career_applications", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  company: text("company").notNull(),
  role: text("role").notNull(),
  jobUrl: text("job_url").default("").notNull(),
  jobDescription: text("job_description").default("").notNull(),
  deadline: date("deadline"),
  interest: text("interest").default("").notNull(),
  stage: text("stage").$type<CareerApplicationStage>().default("saved").notNull(),
  outcome: text("outcome").$type<CareerApplicationOutcome>(),
  contactName: text("contact_name").default("").notNull(),
  contactEmail: text("contact_email").default("").notNull(),
  notes: text("notes").default("").notNull(),
  submission: jsonb("submission").$type<CareerSubmission>(),
  ...timestamps,
}, (table) => [
  index("career_applications_user_stage_idx").on(table.userId, table.stage),
  check("career_applications_stage_check", sql`${table.stage} in ('saved','preparing','applied','interviewing','offer','closed')`),
  check("career_applications_outcome_check", sql`(${table.stage} = 'closed' and ${table.outcome} is not null and ${table.outcome} in ('accepted','rejected','withdrawn','closed')) or (${table.stage} <> 'closed' and ${table.outcome} is null)`),
]);

export const careerActivities = pgTable("career_activities", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  applicationId: uuid("application_id").notNull().references(() => careerApplications.id, { onDelete: "cascade" }),
  kind: text("kind").$type<"note" | "interview" | "assignment" | "follow_up">().default("note").notNull(),
  title: text("title").notNull(),
  notes: text("notes").default("").notNull(),
  occurredOn: date("occurred_on"),
  taskId: uuid("task_id").references(() => tasks.id, { onDelete: "set null" }),
  eventId: uuid("event_id").references(() => externalEvents.id, { onDelete: "set null" }),
  ...timestamps,
}, (table) => [
  index("career_activities_application_idx").on(table.userId, table.applicationId),
  check("career_activities_kind_check", sql`${table.kind} in ('note','interview','assignment','follow_up')`),
]);

export const careerPublications = pgTable("career_publications", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind").$type<"portfolio" | "resume">().notNull(),
  snapshot: jsonb("snapshot").$type<CareerPublicationContent>().notNull(),
  active: boolean("active").default(false).notNull(),
  publishedAt: timestamp("published_at", { withTimezone: true }).defaultNow().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  uniqueIndex("career_publications_active_unique").on(table.userId, table.kind).where(sql`${table.active}`),
  check("career_publications_kind_check", sql`${table.kind} in ('portfolio','resume') and ${table.snapshot}->>'kind' = ${table.kind}`),
]);

export const careerAssets = pgTable("career_assets", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  pathname: text("pathname").notNull(),
  contentType: text("content_type").notNull(),
  size: integer("size").notNull(),
  originalName: text("original_name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [uniqueIndex("career_assets_pathname_unique").on(table.pathname), index("career_assets_user_idx").on(table.userId)]);

// Agent persistence deliberately contains no runtime SDK objects or raw model logs.
export type * from "./agent-types.js";
export const agentConversations = pgTable("agent_conversations", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  // Retain the scope after project deletion; never promote it to an unrestricted chat.
  thinkingProjectId: uuid("thinking_project_id"),
  runtimeHostId: text("runtime_host_id"),
  runtimeThreadId: text("runtime_thread_id"),
  lastCommittedTurnId: text("last_committed_turn_id"),
  runtimeUsageTotal: jsonb("runtime_usage_total").$type<import("./agent-types.js").AgentUsage>(),
  ...timestamps,
}, (table) => [
  uniqueIndex("agent_conversations_id_user_unique").on(table.id, table.userId),
  index("agent_conversations_user_updated_idx").on(table.userId, table.updatedAt),
  check("agent_conversations_anchor_check", sql`(${table.runtimeHostId} is null and ${table.runtimeThreadId} is null and ${table.lastCommittedTurnId} is null) or (${table.runtimeHostId} is not null and ${table.runtimeThreadId} is not null and ${table.lastCommittedTurnId} is not null)`),
]);
export const agentRuns = pgTable("agent_runs", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  requestId: uuid("request_id").notNull(),
  kind: text("kind").$type<AgentRunKind>().default("today_digest").notNull(),
  conversationId: uuid("conversation_id"),
  prompt: text("prompt"),
  runtimeBinding: jsonb("runtime_binding").$type<AgentRuntimeBinding>(),
  runtime: text("runtime").default("sdk").notNull(),
  runtimeVersion: text("runtime_version").default("1").notNull(),
  status: text("status").$type<AgentRunStatus>().default("queued").notNull(),
  context: jsonb("context").$type<Record<string, unknown>>().notNull(),
  result: jsonb("result").$type<AgentRunResult>(),
  generation: integer("generation").default(0).notNull(),
  attempts: integer("attempts").default(0).notNull(),
  toolCalls: integer("tool_calls").default(0).notNull(),
  progress: jsonb("progress").$type<import("./agent-types.js").AgentProgress>(),
  startedAt: timestamp("started_at", { withTimezone: true }),
  workerId: text("worker_id"),
  leaseUntil: timestamp("lease_until", { withTimezone: true }),
  deadlineAt: timestamp("deadline_at", { withTimezone: true }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  cancelRequestedAt: timestamp("cancel_requested_at", { withTimezone: true }),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  errorCode: text("error_code"),
  eventSequence: integer("event_sequence").default(0).notNull(),
  ...timestamps,
}, (table) => [
  uniqueIndex("agent_runs_user_request_unique").on(table.userId, table.requestId),
  uniqueIndex("agent_runs_id_user_unique").on(table.id, table.userId),
  foreignKey({ columns: [table.conversationId, table.userId], foreignColumns: [agentConversations.id, agentConversations.userId], name: "agent_runs_conversation_owner_fk" }).onDelete("cascade"),
  index("agent_runs_conversation_created_idx").on(table.conversationId, table.createdAt),
  uniqueIndex("agent_runs_conversation_active_unique").on(table.conversationId).where(sql`${table.kind} = 'chat_turn' and ${table.status} in ('queued','running')`),
  index("agent_runs_queue_idx").on(table.status, table.createdAt),
  index("agent_runs_user_created_idx").on(table.userId, table.createdAt),
  check("agent_runs_status_check", sql`${table.status} in ('queued','running','succeeded','failed','cancelled','interrupted')`),
  check("agent_runs_attempt_check", sql`${table.attempts} between 0 and 2 and ${table.generation} >= 0`),
  check("agent_runs_tool_calls_check", sql`${table.toolCalls} between 0 and 20`),
  check("agent_runs_kind_check", sql`(${table.kind} = 'today_digest' and ${table.conversationId} is null and ${table.prompt} is null and ${table.runtimeBinding} is null) or (${table.kind} = 'chat_turn' and ${table.conversationId} is not null and ${table.prompt} is not null and length(${table.prompt}) between 1 and 4000 and ((${table.status} = 'succeeded' and ${table.runtimeBinding} is not null) or (${table.status} <> 'succeeded' and ${table.runtimeBinding} is null)))`),
  check("agent_runs_result_check", sql`(${table.status} = 'succeeded' and ${table.result} is not null) or (${table.status} <> 'succeeded' and ${table.result} is null)`),
]);
export const agentEvents = pgTable("agent_events", {
  id: uuid("id").defaultRandom().primaryKey(),
  runId: uuid("run_id").notNull().references(() => agentRuns.id, { onDelete: "cascade" }),
  sequence: integer("sequence").notNull(),
  generation: integer("generation").notNull(),
  code: text("code").$type<AgentEventCode>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [uniqueIndex("agent_events_run_sequence_unique").on(table.runId, table.sequence), check("agent_events_code_check", sql`${table.code} in ('queued','claimed','retrying','succeeded','failed','cancelled','interrupted')`)]);
export const agentRunSources = pgTable("agent_run_sources", {
  runId: uuid("run_id").notNull().references(() => agentRuns.id, { onDelete: "cascade" }),
  generation: integer("generation").notNull(),
  sourceId: text("source_id").notNull(),
  source: jsonb("source").$type<import("./agent-types.js").AgentSource>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [uniqueIndex("agent_run_sources_ref_unique").on(table.runId, table.generation, table.sourceId), check("agent_run_sources_generation_check", sql`${table.generation} > 0`)]);
export const agentActions = pgTable("agent_actions", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  runId: uuid("run_id").notNull(),
  generation: integer("generation").notNull(),
  kind: text("kind").notNull(),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  sourceId: text("source_id"),
  expectedRevision: text("expected_revision"),
  payloadHash: text("payload_hash").notNull(),
  status: text("status").$type<"pending" | "applied" | "rejected">().default("pending").notNull(),
  applicationResult: jsonb("application_result").$type<{ id: string; url: string; title?: string }>(),
  appliedAt: timestamp("applied_at", { withTimezone: true }),
  ...timestamps,
}, (table) => [
  foreignKey({ columns: [table.runId, table.userId], foreignColumns: [agentRuns.id, agentRuns.userId], name: "agent_actions_run_owner_fk" }).onDelete("cascade"),
  uniqueIndex("agent_actions_payload_unique").on(table.runId, table.generation, table.payloadHash),
  check("agent_actions_status_check", sql`${table.status} in ('pending','applied','rejected')`),
  check("agent_actions_kind_check", sql`${table.kind} in ('knowledge_create','knowledge_update','task_create','task_move')`),
  check("agent_actions_generation_check", sql`${table.generation} > 0`),
]);
export const agentIntegrations = pgTable("agent_integrations", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  tokenHash: text("token_hash").notNull(),
  scopes: jsonb("scopes").$type<AgentIntegrationScope[]>().notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [uniqueIndex("agent_integrations_token_hash_unique").on(table.tokenHash), index("agent_integrations_user_idx").on(table.userId)]);
export const agentProposals = pgTable("agent_proposals", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  runId: uuid("run_id"),
  plannerToken: text("planner_token").notNull(),
  plannerPreview: jsonb("planner_preview").$type<Record<string, unknown>>().notNull(),
  payloadHash: text("payload_hash").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  status: text("status").$type<AgentProposalStatus>().default("pending").notNull(),
  selectedTaskIds: jsonb("selected_task_ids").$type<string[]>(),
  selectionHash: text("selection_hash"),
  executionRequestId: uuid("execution_request_id"),
  applicationResult: jsonb("application_result").$type<{ timeBlockIds: string[]; queued: true; replayed: boolean }>(),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  ...timestamps,
}, (table) => [
  foreignKey({ columns: [table.runId, table.userId], foreignColumns: [agentRuns.id, agentRuns.userId], name: "agent_proposals_run_owner_fk" }).onDelete("cascade"),
  index("agent_proposals_user_created_idx").on(table.userId, table.createdAt),
  uniqueIndex("agent_proposals_execution_unique").on(table.executionRequestId),
  check("agent_proposals_status_check", sql`${table.status} in ('pending','approved','rejected','applied')`),
  check("agent_proposals_selection_check", sql`(${table.selectionHash} is null and ${table.selectedTaskIds} is null and ${table.executionRequestId} is null) or (${table.selectionHash} is not null and ${table.selectedTaskIds} is not null and ${table.executionRequestId} is not null)`),
]);
export const agentWorkerNonces = pgTable("agent_worker_nonces", {
  requestId: uuid("request_id").primaryKey(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, (table) => [index("agent_worker_nonces_expires_idx").on(table.expiresAt)]);

export const ledgerScenarioWorkspaces = pgTable("ledger_scenario_workspaces", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  version: integer("version").default(1).notNull(),
  baseline: jsonb("baseline").$type<unknown>().notNull(),
  scenarios: jsonb("scenarios").$type<unknown>().notNull(),
  revision: integer("revision").default(1).notNull(),
  revisionToken: uuid("revision_token").defaultRandom().notNull(),
  ...timestamps,
}, (table) => [
  check("ledger_scenario_workspaces_version_check", sql`${table.version} = 1`),
  check("ledger_scenario_workspaces_revision_check", sql`${table.revision} > 0`),
  check("ledger_scenario_workspaces_baseline_check", sql`jsonb_typeof(${table.baseline}) = 'object'`),
  check("ledger_scenario_workspaces_scenarios_check", sql`jsonb_typeof(${table.scenarios}) = 'array' and jsonb_array_length(${table.scenarios}) <= 2`),
]);

export const ledgerMonthlyReports = pgTable("ledger_monthly_reports", {
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  month: text("month").notNull(),
  content: jsonb("content").$type<unknown>().notNull(),
  revision: integer("revision").default(1).notNull(),
  revisionToken: uuid("revision_token").defaultRandom().notNull(),
  ...timestamps,
}, (table) => [
  primaryKey({ columns: [table.userId, table.month] }),
  check("ledger_monthly_reports_month_check", sql`${table.month} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$' and substring(${table.month}, 1, 4)::integer between 1900 and 9998`),
  check("ledger_monthly_reports_revision_check", sql`${table.revision} > 0`),
  check("ledger_monthly_reports_content_check", sql`jsonb_typeof(${table.content}) = 'object' and ${table.content}->>'month' is not null and ${table.content}->>'month' = ${table.month}`),
]);

// A thought is a view over one knowledge document, independent of its project memberships.
export const thinkingThoughts = pgTable("thinking_thoughts", {
  documentId: uuid("document_id").primaryKey().references(() => documents.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind").$type<ThoughtKind>().default("note").notNull(),
  summary: text("summary").default("").notNull(),
  decisionStatus: text("decision_status").$type<"unconfirmed" | "confirmed">().default("unconfirmed").notNull(),
  confirmedDocumentRevision: text("confirmed_document_revision"),
  revision: integer("revision").default(1).notNull(),
  ...timestamps,
}, (table) => [
  uniqueIndex("thinking_thoughts_owner_unique").on(table.documentId, table.userId),
  index("thinking_thoughts_user_updated_idx").on(table.userId, table.updatedAt),
  check("thinking_thoughts_kind_check", sql`${table.kind} in ('note','question','evidence','decision')`),
  check("thinking_thoughts_decision_check", sql`${table.decisionStatus} in ('unconfirmed','confirmed') and (${table.decisionStatus} <> 'confirmed' or ${table.confirmedDocumentRevision} is not null)`),
  check("thinking_thoughts_revision_check", sql`${table.revision} > 0`),
]);

export const thinkingProjectLinks = pgTable("thinking_project_links", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  thoughtId: uuid("thought_id").notNull(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  ...timestamps,
}, (table) => [
  foreignKey({ columns: [table.thoughtId, table.userId], foreignColumns: [thinkingThoughts.documentId, thinkingThoughts.userId], name: "thinking_links_thought_owner_fk" }).onDelete("cascade"),
  uniqueIndex("thinking_links_membership_unique").on(table.userId, table.thoughtId, table.projectId),
  index("thinking_links_project_idx").on(table.userId, table.projectId),
]);

export const thinkingRelations = pgTable("thinking_relations", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  fromThoughtId: uuid("from_thought_id").notNull(),
  toThoughtId: uuid("to_thought_id").notNull(),
  kind: text("kind").$type<ThoughtRelationKind>().notNull(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  ...timestamps,
}, (table) => [
  foreignKey({ columns: [table.fromThoughtId, table.userId], foreignColumns: [thinkingThoughts.documentId, thinkingThoughts.userId], name: "thinking_relations_from_owner_fk" }).onDelete("cascade"),
  foreignKey({ columns: [table.toThoughtId, table.userId], foreignColumns: [thinkingThoughts.documentId, thinkingThoughts.userId], name: "thinking_relations_to_owner_fk" }).onDelete("cascade"),
  uniqueIndex("thinking_relations_edge_unique").on(table.userId, table.projectId, table.fromThoughtId, table.toThoughtId, table.kind),
  check("thinking_relations_self_check", sql`${table.fromThoughtId} <> ${table.toThoughtId}`),
  check("thinking_relations_kind_check", sql`${table.kind} in ('related','supports','challenges','extends','questions')`),
]);

export const thinkingSources = pgTable("thinking_sources", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  thoughtId: uuid("thought_id").notNull(),
  snapshot: jsonb("snapshot").$type<ThinkingSourceSnapshot>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  foreignKey({ columns: [table.thoughtId, table.userId], foreignColumns: [thinkingThoughts.documentId, thinkingThoughts.userId], name: "thinking_sources_thought_owner_fk" }).onDelete("cascade"),
  index("thinking_sources_thought_idx").on(table.userId, table.thoughtId),
]);

// Snapshots and receipts must outlive conversation cleanup and source detachment.
export const thinkingEvents = pgTable("thinking_events", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  thoughtId: uuid("thought_id"),
  projectId: uuid("project_id"),
  type: text("type").notNull(),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [index("thinking_events_thought_idx").on(table.userId, table.thoughtId, table.createdAt)]);

export const thinkingProposals = pgTable("thinking_proposals", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").notNull(),
  runId: uuid("run_id").notNull(),
  context: jsonb("context").$type<ThinkingContext>().notNull(),
  payload: jsonb("payload").$type<ThinkingProposalPayload>().notNull(),
  payloadHash: text("payload_hash").notNull(),
  status: text("status").$type<"pending" | "applied">().default("pending").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  uniqueIndex("thinking_proposals_run_unique").on(table.runId),
  uniqueIndex("thinking_proposals_owner_unique").on(table.id, table.userId),
  index("thinking_proposals_project_idx").on(table.userId, table.projectId),
  check("thinking_proposals_status_check", sql`${table.status} in ('pending','applied')`),
]);

export const thinkingApplications = pgTable("thinking_applications", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  proposalId: uuid("proposal_id").notNull(),
  requestId: uuid("request_id").notNull(),
  selectionHash: text("selection_hash").notNull(),
  result: jsonb("result").$type<ThinkingApplicationResult>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  foreignKey({ columns: [table.proposalId, table.userId], foreignColumns: [thinkingProposals.id, thinkingProposals.userId], name: "thinking_applications_proposal_owner_fk" }).onDelete("cascade"),
  uniqueIndex("thinking_applications_request_unique").on(table.userId, table.requestId),
  uniqueIndex("thinking_applications_proposal_unique").on(table.proposalId),
]);
