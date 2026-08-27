import { sql } from "drizzle-orm";
import {
  AnyPgColumn,
  boolean,
  check,
  date,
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
]);
export const notificationKindEnum = pgEnum("notification_kind", [
  "today_digest",
  "time_block_reminder",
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
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [uniqueIndex("users_email_unique").on(sql`lower(${table.email})`)],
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

export const creditCards = pgTable(
  "credit_cards",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    statementClosingDay: integer("statement_closing_day").notNull(),
    paymentDay: integer("payment_day").notNull(),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("credit_cards_user_name_unique").on(table.userId, table.name),
    index("credit_cards_user_idx").on(table.userId),
    check(
      "credit_cards_statement_closing_day_check",
      sql`${table.statementClosingDay} between 1 and 31`,
    ),
    check("credit_cards_payment_day_check", sql`${table.paymentDay} between 1 and 31`),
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
    position: integer("position").default(0).notNull(),
    ...timestamps,
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.id] }),
    index("available_items_user_position_idx").on(table.userId, table.position),
    index("available_items_credit_card_idx").on(table.userId, table.creditCardId),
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
    index("documents_user_parent_position_idx").on(
      table.userId,
      table.parentId,
      table.position,
    ),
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
        (${table.kind} = 'today_digest' and ${table.localTime} is not null and ${table.leadMinutes} is null)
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
