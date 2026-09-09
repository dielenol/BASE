import { createHash } from "node:crypto";

import { getTableColumns, getTableName, type Table } from "drizzle-orm";
import type { Client } from "pg";

import * as schema from "../../packages/db-schema/src/schema";

export type ImportRow = Record<string, unknown>;
export const learningImportTables = [
  ["users", schema.learningProfiles],
  ["diagnostic_attempts", schema.learningDiagnosticAttempts],
  ["lesson_progress", schema.learningLessonProgress],
  ["lesson_check_attempts", schema.learningLessonCheckAttempts],
  ["assignment_instances", schema.learningAssignmentInstances],
  ["submissions", schema.learningSubmissions],
  ["study_sessions", schema.learningStudySessions],
  ["coding_test_attempts", schema.learningCodingTestAttempts],
  ["weekly_reviews", schema.learningWeeklyReviews],
  ["ai_runs", schema.learningAiRuns],
  ["career_stories", schema.learningCareerStories],
  ["glossary_reviews", schema.learningGlossaryReviews],
  ["competency_evidence", schema.learningCompetencyEvidence],
  ["curriculum_condition_activations", schema.learningCurriculumConditionActivations],
].map(([source, table]) => {
  const typedTable = table as Table;
  return {
    source: source as string,
    target: getTableName(typedTable),
    columns: Object.values(getTableColumns(typedTable)).map((column) => column.name),
    jsonColumns: Object.values(getTableColumns(typedTable))
      .filter((column) => column.dataType === "json")
      .map((column) => column.name),
  };
});

export class LearningImportError extends Error {
  constructor(public readonly code: string) {
    super(code);
    this.name = "LearningImportError";
  }
}

/** New destination-only nullable fields must not change the legacy source contract. */
function legacySourceColumns(table: (typeof learningImportTables)[number]) {
  return table.columns.filter((column) => column !== "legacy_source_user_id" &&
    !(table.source === "competency_evidence" && column === "assessment"));
}

export type LearningSnapshot = {
  sourceOwnerId: string;
  tables: Record<string, ImportRow[]>;
};

export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    return `{${Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

export function snapshotFingerprint(snapshot: LearningSnapshot) {
  return createHash("sha256").update(canonicalJson(snapshot)).digest("hex");
}

/** Do not permit host/socket overrides hidden inside query parameters. */
export function parseImportDatabaseUrl(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new LearningImportError("INVALID_DATABASE_URL");
  }
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !url.hostname ||
    !url.pathname.slice(1) ||
    url.hash ||
    [...url.searchParams.keys()].some(
      (key) => !["sslmode", "connect_timeout", "application_name", "channel_binding"].includes(key),
    )
  ) {
    throw new LearningImportError("INVALID_DATABASE_URL");
  }
  return url;
}

export function assertDifferentDatabases(source: string, destination: string) {
  const identity = (value: string) => {
    const url = parseImportDatabaseUrl(value);
    const host = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
      ? "loopback"
      : url.hostname.toLowerCase();
    return `${host}:${url.port || "5432"}${decodeURIComponent(url.pathname)}`;
  };
  if (identity(source) === identity(destination))
    throw new LearningImportError("SOURCE_EQUALS_DESTINATION");
}

/** Run after BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY. */
export async function assertLegacySource(client: Client) {
  const result = await client.query<{ data_type: string }>(
    "SELECT data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'id'",
  );
  // Also rejects a Life OS database reached through a different DNS name or pooler.
  if (result.rows[0]?.data_type !== "text")
    throw new LearningImportError("SOURCE_IS_NOT_LEGACY_LEARNING");
  for (const table of learningImportTables) {
    const actual = await client.query<{ column_name: string }>(
      "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1",
      [table.source],
    );
    const expected = legacySourceColumns(table).sort();
    if (
      canonicalJson(actual.rows.map((row) => row.column_name).sort()) !== canonicalJson(expected)
    ) {
      throw new LearningImportError(`SOURCE_SCHEMA_MISMATCH:${table.source}`);
    }
  }
}

export async function listLearningOwners(client: Client) {
  const owners = await client.query<{ id: string }>("SELECT id FROM public.users ORDER BY id");
  const result: { sourceOwnerId: string; counts: Record<string, number> }[] = [];
  for (const owner of owners.rows) {
    const counts: Record<string, number> = { users: 1 };
    for (const table of learningImportTables.slice(1)) {
      const count = await client.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM public."${table.source}" WHERE user_id = $1`,
        [owner.id],
      );
      counts[table.source] = Number(count.rows[0].count);
    }
    result.push({ sourceOwnerId: owner.id, counts });
  }
  return result;
}

export async function readLearningSnapshot(
  client: Client,
  sourceOwnerId: string,
): Promise<LearningSnapshot> {
  const tables: Record<string, ImportRow[]> = {};
  for (const table of learningImportTables) {
    const key = table.source === "users" ? "id" : "user_id";
    const result = await client.query<{ row: ImportRow }>(
      `SELECT to_jsonb(t) AS row FROM public."${table.source}" t WHERE "${key}" = $1 ORDER BY id`,
      [sourceOwnerId],
    );
    tables[table.source] = result.rows.map(({ row }) => row);
  }
  if (tables.users.length !== 1) throw new LearningImportError("SOURCE_OWNER_NOT_FOUND");
  return { sourceOwnerId, tables };
}

export function mapLearningSnapshot(snapshot: LearningSnapshot, targetUserId: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetUserId)) {
    throw new LearningImportError("INVALID_TARGET_USER_UUID");
  }
  const mapped: Record<string, ImportRow[]> = {};
  for (const table of learningImportTables) {
    const rows = snapshot.tables[table.source];
    if (!rows || (table.source === "users" && rows.length !== 1))
      throw new LearningImportError("INCOMPLETE_SOURCE_SNAPSHOT");
    mapped[table.target] = rows.map((row) => {
      const sourceColumns = legacySourceColumns(table).sort();
      if (canonicalJson(Object.keys(row).sort()) !== canonicalJson(sourceColumns))
        throw new LearningImportError(`SOURCE_ROW_SHAPE:${table.source}`);
      if (row[table.source === "users" ? "id" : "user_id"] !== snapshot.sourceOwnerId)
        throw new LearningImportError("SOURCE_OWNER_MISMATCH");
      return table.source === "users"
        ? { ...row, id: targetUserId, legacy_source_user_id: snapshot.sourceOwnerId }
        : { ...row, user_id: targetUserId, ...(table.source === "competency_evidence" ? { assessment: null } : {}) };
    });
  }
  const assignments = new Set(mapped.learning_assignment_instances.map((row) => row.id));
  if (mapped.learning_submissions.some((row) => !assignments.has(row.assignment_instance_id))) {
    throw new LearningImportError("CROSS_OWNER_ASSIGNMENT_REFERENCE");
  }
  return mapped;
}

/** Exact comparisons deliberately reject edits or extra data instead of overwriting a live profile. */
export function classifyLearningImport(
  expected: Record<string, ImportRow[]>,
  existing: Record<string, ImportRow[]>,
) {
  const sorted = (rows: ImportRow[]) =>
    [...rows].sort((a, b) => String(a.id).localeCompare(String(b.id)));
  if (Object.values(existing).every((rows) => rows.length === 0)) return "insert" as const;
  if (
    learningImportTables.every(
      ({ target }) =>
        canonicalJson(sorted(expected[target])) === canonicalJson(sorted(existing[target])),
    )
  )
    return "already_imported" as const;
  throw new LearningImportError("DESTINATION_LEARNING_DATA_CONFLICT");
}

/** Caller owns an open destination transaction. No updates, deletes, or conflict-overwrites occur. */
export async function importLearningSnapshot(
  client: Client,
  snapshot: LearningSnapshot,
  targetUserId: string,
  apply: boolean,
) {
  const mapped = mapLearningSnapshot(snapshot, targetUserId);
  // A legacy owner has one Life OS identity, even when its snapshot has no child records.
  await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
    `life-os:learning-import-source:${snapshot.sourceOwnerId}`,
  ]);
  await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
    `life-os:learning-import:${targetUserId}`,
  ]);
  const targetUser = await client.query("SELECT id FROM public.users WHERE id = $1 FOR KEY SHARE", [
    targetUserId,
  ]);
  if (targetUser.rowCount !== 1) throw new LearningImportError("TARGET_LIFE_USER_NOT_FOUND");
  const mappedOwner = await client.query(
    "SELECT id FROM public.learning_profiles WHERE legacy_source_user_id = $1 AND id <> $2 LIMIT 1",
    [snapshot.sourceOwnerId, targetUserId],
  );
  if (mappedOwner.rowCount) throw new LearningImportError("SOURCE_OWNER_ALREADY_MAPPED");
  const current: Record<string, ImportRow[]> = {};
  for (const table of learningImportTables) {
    const key = table.source === "users" ? "id" : "user_id";
    const result = await client.query<{ row: ImportRow }>(
      `SELECT to_jsonb(t) AS row FROM public."${table.target}" t WHERE "${key}" = $1 ORDER BY id`,
      [targetUserId],
    );
    current[table.target] = result.rows.map(({ row }) => row);
    if (table.source !== "users" && mapped[table.target].length) {
      const collision = await client.query(
        `SELECT id FROM public."${table.target}" WHERE id = ANY($1::uuid[]) AND user_id <> $2 LIMIT 1`,
        [mapped[table.target].map((row) => row.id), targetUserId],
      );
      if (collision.rowCount)
        throw new LearningImportError(`DESTINATION_ID_COLLISION:${table.target}`);
    }
  }
  const status = classifyLearningImport(mapped, current);
  if (apply && status === "insert") {
    for (const table of learningImportTables) {
      for (const row of mapped[table.target]) {
        const values = table.columns.map((column) => {
          const value = row[column];
          // pg encodes JS arrays as PG arrays; persisted JSON must stay JSON.
          return value !== null && table.jsonColumns.includes(column)
            ? JSON.stringify(value)
            : value;
        });
        await client.query(
          `INSERT INTO public."${table.target}" (${table.columns.map((column) => `"${column}"`).join(",")}) VALUES (${values.map((_, index) => `$${index + 1}`).join(",")})`,
          values,
        );
      }
    }
    for (const table of learningImportTables) {
      const key = table.source === "users" ? "id" : "user_id";
      const result = await client.query<{ row: ImportRow }>(
        `SELECT to_jsonb(t) AS row FROM public."${table.target}" t WHERE "${key}" = $1 ORDER BY id`,
        [targetUserId],
      );
      current[table.target] = result.rows.map(({ row }) => row);
    }
    if (classifyLearningImport(mapped, current) !== "already_imported")
      throw new LearningImportError("POST_IMPORT_VERIFICATION_FAILED");
  }
  return {
    status: status === "insert" ? (apply ? "imported" : "ready") : status,
    sourceOwnerId: snapshot.sourceOwnerId,
    targetUserId,
    fingerprint: snapshotFingerprint(snapshot),
    counts: Object.fromEntries(
      learningImportTables.map(({ source, target }) => [target, snapshot.tables[source].length]),
    ),
  };
}
