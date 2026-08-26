import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

import dotenv from "dotenv";
import { Client } from "pg";

type Row = Record<string, unknown>;
type ColumnDefinition = {
  name: string;
  dataType: string;
  udtName: string;
};
type ColumnCatalog = Map<string, ColumnDefinition[]>;

const SOURCE_ENV_PATH = path.resolve(".env.production-source.local");
const TARGET_ENV_PATH = path.resolve(".env.local");

const allTables = [
  "areas",
  "available_items",
  "backups",
  "blob_assets",
  "calendar_mutation_queue",
  "calendar_sync_channels",
  "card_syncs",
  "collection_records",
  "collections",
  "documents",
  "external_calendars",
  "external_events",
  "games",
  "google_connections",
  "ledger_classification_history",
  "ledger_duplicate_candidates",
  "ledger_entries",
  "ledger_import_tombstones",
  "ledger_settings",
  "notification_deliveries",
  "notion_imports",
  "projects",
  "push_subscriptions",
  "side_projects",
  "tags",
  "task_series",
  "task_tags",
  "tasks",
  "time_blocks",
  "users",
  "weekly_reviews",
] as const;

const cloneTables = [
  "users",
  "areas",
  "blob_assets",
  "games",
  "projects",
  "task_series",
  "tags",
  "external_calendars",
  "ledger_entries",
  "ledger_settings",
  "card_syncs",
  "ledger_import_tombstones",
  "ledger_duplicate_candidates",
  "ledger_classification_history",
  "available_items",
  "side_projects",
  "notion_imports",
  "documents",
  "collections",
  "tasks",
  "external_events",
  "collection_records",
  "task_tags",
  "time_blocks",
  "weekly_reviews",
] as const;

const excludedTables = [
  "google_connections",
  "calendar_sync_channels",
  "calendar_mutation_queue",
  "push_subscriptions",
  "notification_deliveries",
  "backups",
] as const;

type CloneTable = (typeof cloneTables)[number];

assertClonePlan();
const args = parseArgs(process.argv.slice(2));
if (args.help) {
  console.log(`Usage:
  pnpm db:clone:production                 # dry-run
  pnpm db:clone:production -- --apply      # replace local data
  pnpm db:clone:production -- --email you@example.com`);
  process.exit(0);
}

const sourceEnv = readEnvFile(SOURCE_ENV_PATH);
const targetEnv = readEnvFile(TARGET_ENV_PATH);
const sourceUrl = requiredValue(
  sourceEnv.DATABASE_URL_UNPOOLED ?? sourceEnv.DATABASE_URL,
  "DATABASE_URL_UNPOOLED or DATABASE_URL in .env.production-source.local",
);
const targetUrl = requiredValue(targetEnv.DATABASE_URL, "DATABASE_URL in .env.local");
const email = requiredValue(
  args.email ??
    nonEmpty(targetEnv.AUTH_DEV_EMAIL) ??
    nonEmpty(targetEnv.ALLOWED_GOOGLE_EMAIL) ??
    nonEmpty(sourceEnv.ALLOWED_GOOGLE_EMAIL),
  "--email, AUTH_DEV_EMAIL, or ALLOWED_GOOGLE_EMAIL",
).toLowerCase();

assertEnvironmentSafety(sourceEnv, targetEnv, sourceUrl, targetUrl);

const source = new Client({ connectionString: normalizeConnectionString(sourceUrl) });
const target = new Client({ connectionString: normalizeConnectionString(targetUrl) });

try {
  await Promise.all([source.connect(), target.connect()]);
  await source.query("SET default_transaction_read_only TO on");

  const [sourceColumns, targetColumns] = await Promise.all([
    readColumnCatalog(source),
    readColumnCatalog(target),
  ]);
  assertCompatibleSchema(sourceColumns, targetColumns);

  const localBefore = await countAllRows(target);
  const snapshot = await readProductionSnapshot(source, sourceColumns, email);

  if (!args.apply) {
    console.log(
      JSON.stringify(
        {
          mode: "dry-run",
          source: ".env.production-source.local",
          target: ".env.local",
          email,
          productionRows: summarize(snapshot.rows),
          localRowsBefore: localBefore,
          excludedFromClone: excludedTables,
          readyToApply: true,
          applyCommand: "pnpm db:clone:production -- --apply",
        },
        null,
        2,
      ),
    );
  } else {
    await replaceLocalData(target, targetColumns, snapshot.rows);
    const verification = await readTargetSnapshot(target, targetColumns, snapshot.userId);
    const mismatches = compareSnapshots(snapshot.rows, verification);
    const excludedCounts = await countTables(target, excludedTables);
    const uncleared = Object.entries(excludedCounts).filter(([, count]) => count !== 0);

    if (mismatches.length > 0 || uncleared.length > 0) {
      throw new Error(
        `Clone verification failed. Data mismatches: ${mismatches.join(", ") || "none"}; uncleared runtime tables: ${uncleared.map(([table]) => table).join(", ") || "none"}.`,
      );
    }

    console.log(
      JSON.stringify(
        {
          mode: "applied",
          source: ".env.production-source.local",
          target: ".env.local",
          email,
          rows: summarize(verification),
          verified: true,
          excludedAndCleared: excludedTables,
        },
        null,
        2,
      ),
    );
  }
} finally {
  await Promise.allSettled([source.end(), target.end()]);
}

async function readProductionSnapshot(
  client: Client,
  columnsByTable: ColumnCatalog,
  email: string,
) {
  await client.query("BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
  try {
    const result = await client.query<{ id: string }>(
      "SELECT id FROM users WHERE lower(email) = lower($1) LIMIT 1",
      [email],
    );
    const userId = result.rows[0]?.id;
    if (!userId) throw new Error(`Production user does not exist for ${email}.`);

    const rows = await readUserRows(client, columnsByTable, userId, true);
    await client.query("COMMIT");
    return { userId, rows };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

async function readTargetSnapshot(
  client: Client,
  columnsByTable: ColumnCatalog,
  userId: string,
) {
  return readUserRows(client, columnsByTable, userId);
}

async function readUserRows(
  client: Client,
  columnsByTable: ColumnCatalog,
  userId: string,
  sanitizeRuntimeState = false,
) {
  const rows = new Map<CloneTable, Row[]>();

  for (const table of cloneTables) {
    const columns = columnsFor(columnsByTable, table);
    const projection = columns.map((column) => `t.${quoteIdentifier(column.name)}`).join(", ");
    let query: string;

    if (table === "users") {
      query = `SELECT ${projection} FROM ${quoteIdentifier(table)} t WHERE t.id = $1`;
    } else if (table === "task_tags") {
      query = `SELECT ${projection}
        FROM ${quoteIdentifier(table)} t
        INNER JOIN tasks owner_task ON owner_task.id = t.task_id
        WHERE owner_task.user_id = $1`;
    } else {
      query = `SELECT ${projection} FROM ${quoteIdentifier(table)} t WHERE t.user_id = $1`;
    }

    const result = await client.query<Row>(query, [userId]);
    rows.set(table, sanitizeRuntimeState ? sanitizeRows(table, result.rows) : result.rows);
  }

  assertSelfReferences(rows, "documents", "parent_id");
  assertSelfReferences(rows, "tasks", "parent_task_id");
  return rows;
}

async function replaceLocalData(
  client: Client,
  columnsByTable: ColumnCatalog,
  rowsByTable: Map<CloneTable, Row[]>,
) {
  await client.query("BEGIN");
  try {
    await client.query("SET TRANSACTION ISOLATION LEVEL SERIALIZABLE");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
      "life-os-production-data-clone",
    ]);
    await client.query(
      `TRUNCATE TABLE ${allTables.map(quoteIdentifier).join(", ")} RESTART IDENTITY CASCADE`,
    );

    for (const table of cloneTables) {
      const columns = columnsFor(columnsByTable, table);
      const rows = rowsByTable.get(table) ?? [];
      const parentColumn =
        table === "documents" ? "parent_id" : table === "tasks" ? "parent_task_id" : null;
      const insertRows = parentColumn
        ? rows.map((row) => ({ ...row, [parentColumn]: null }))
        : rows;

      await insertRowsInBatches(client, table, columns, insertRows);

      if (parentColumn) {
        for (const row of rows) {
          if (row[parentColumn] == null) continue;
          await client.query(
            `UPDATE ${quoteIdentifier(table)} SET ${quoteIdentifier(parentColumn)} = $1 WHERE id = $2`,
            [row[parentColumn], row.id],
          );
        }
      }
    }

    const clonedUserId = rowsByTable.get("users")?.[0]?.id;
    if (typeof clonedUserId !== "string") throw new Error("Cloned user ID is missing.");
    const verification = await readUserRows(client, columnsByTable, clonedUserId);
    const mismatches = compareSnapshots(rowsByTable, verification);
    const excludedCounts = await countTables(client, excludedTables);
    const uncleared = Object.entries(excludedCounts).filter(([, count]) => count !== 0);
    if (mismatches.length > 0 || uncleared.length > 0) {
      throw new Error(
        `Pre-commit clone verification failed. Data mismatches: ${mismatches.join(", ") || "none"}; uncleared runtime tables: ${uncleared.map(([table]) => table).join(", ") || "none"}.`,
      );
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

async function insertRowsInBatches(
  client: Client,
  table: CloneTable,
  columns: ColumnDefinition[],
  rows: Row[],
) {
  if (rows.length === 0) return;
  const batchSize = Math.max(1, Math.floor(30_000 / columns.length));

  for (let start = 0; start < rows.length; start += batchSize) {
    const batch = rows.slice(start, start + batchSize);
    const values: unknown[] = [];
    const tuples = batch.map((row) => {
      const placeholders = columns.map((column) => {
        const value = row[column.name];
        values.push(isJsonColumn(column) && value != null ? JSON.stringify(value) : value);
        return `$${values.length}`;
      });
      return `(${placeholders.join(", ")})`;
    });

    await client.query(
      `INSERT INTO ${quoteIdentifier(table)} (${columns.map((column) => quoteIdentifier(column.name)).join(", ")}) VALUES ${tuples.join(", ")}`,
      values,
    );
  }
}

async function readColumnCatalog(client: Client) {
  const result = await client.query<{
    table_name: string;
    column_name: string;
    data_type: string;
    udt_name: string;
  }>(
    `SELECT table_name, column_name, data_type, udt_name
       FROM information_schema.columns
      WHERE table_schema = 'public'
      ORDER BY table_name, ordinal_position`,
  );
  const catalog: ColumnCatalog = new Map();
  for (const row of result.rows) {
    const columns = catalog.get(row.table_name) ?? [];
    columns.push({ name: row.column_name, dataType: row.data_type, udtName: row.udt_name });
    catalog.set(row.table_name, columns);
  }
  return catalog;
}

function assertCompatibleSchema(
  sourceColumns: ColumnCatalog,
  targetColumns: ColumnCatalog,
) {
  const expected = [...allTables].sort();
  const sourceTables = [...sourceColumns.keys()].sort();
  const targetTables = [...targetColumns.keys()].sort();

  if (stableStringify(sourceTables) !== stableStringify(expected)) {
    throw new Error(
      "Production public tables differ from the clone allowlist. Update the clone script first.",
    );
  }
  if (stableStringify(targetTables) !== stableStringify(expected)) {
    throw new Error(
      "Local public tables differ from the clone allowlist. Run migrations or update the clone script first.",
    );
  }

  for (const table of allTables) {
    if (
      stableStringify(sourceColumns.get(table)) !== stableStringify(targetColumns.get(table))
    ) {
      throw new Error(`Schema mismatch for table ${table}. Run matching migrations first.`);
    }
  }
}

function assertClonePlan() {
  const plannedTables = [...cloneTables, ...excludedTables];
  const uniquePlannedTables = [...new Set(plannedTables)].sort();
  if (
    plannedTables.length !== allTables.length ||
    stableStringify(uniquePlannedTables) !== stableStringify([...allTables].sort())
  ) {
    throw new Error(
      "Clone and exclusion table lists must partition every application table exactly once.",
    );
  }
}

function assertSelfReferences(
  rowsByTable: Map<CloneTable, Row[]>,
  table: "documents" | "tasks",
  parentColumn: "parent_id" | "parent_task_id",
) {
  const rows = rowsByTable.get(table) ?? [];
  const ids = new Set(rows.map((row) => row.id));
  const missingParent = rows.find(
    (row) => row[parentColumn] != null && !ids.has(row[parentColumn]),
  );
  if (missingParent) {
    throw new Error(`${table} contains a parent outside the selected production user.`);
  }
}

function sanitizeRows(table: CloneTable, rows: Row[]) {
  if (table !== "external_calendars") return rows;
  return rows.map((row) => ({ ...row, sync_token: null }));
}

function compareSnapshots(expected: Map<CloneTable, Row[]>, actual: Map<CloneTable, Row[]>) {
  return cloneTables.filter(
    (table) => digestRows(expected.get(table) ?? []) !== digestRows(actual.get(table) ?? []),
  );
}

function digestRows(rows: Row[]) {
  const normalized = rows.map(stableStringify).sort();
  return createHash("sha256").update(stableStringify(normalized)).digest("hex");
}

function stableStringify(value: unknown): string {
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Buffer.isBuffer(value)) return JSON.stringify(value.toString("base64"));
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

async function countAllRows(client: Client) {
  return countTables(client, allTables);
}

async function countTables(client: Client, tables: readonly string[]) {
  const counts: Record<string, number> = {};
  for (const table of tables) {
    const result = await client.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM ${quoteIdentifier(table)}`,
    );
    counts[table] = result.rows[0]?.count ?? 0;
  }
  return counts;
}

function summarize(rowsByTable: Map<CloneTable, Row[]>) {
  return Object.fromEntries(cloneTables.map((table) => [table, rowsByTable.get(table)?.length ?? 0]));
}

function columnsFor(catalog: ColumnCatalog, table: string) {
  const columns = catalog.get(table);
  if (!columns?.length) throw new Error(`Missing schema columns for ${table}.`);
  return columns;
}

function isJsonColumn(column: ColumnDefinition) {
  return (
    column.dataType === "json" || column.dataType === "jsonb" || column.udtName === "jsonb"
  );
}

function quoteIdentifier(value: string) {
  if (!/^[a-z_][a-z0-9_]*$/.test(value)) throw new Error(`Unsafe SQL identifier: ${value}`);
  return `"${value}"`;
}

function readEnvFile(file: string) {
  try {
    return dotenv.parse(readFileSync(file));
  } catch (error) {
    throw new Error(`Unable to read ${path.basename(file)}.`, { cause: error });
  }
}

function assertEnvironmentSafety(
  sourceEnv: Record<string, string>,
  targetEnv: Record<string, string>,
  sourceUrl: string,
  targetUrl: string,
) {
  const productionLabels = [sourceEnv.VERCEL_ENV, sourceEnv.VERCEL_TARGET_ENV];
  if (!productionLabels.includes("production")) {
    throw new Error(".env.production-source.local is not marked as a Vercel production environment.");
  }
  if ([targetEnv.VERCEL_ENV, targetEnv.VERCEL_TARGET_ENV].includes("production")) {
    throw new Error(".env.local is marked as production and cannot be used as a clone target.");
  }
  if (databaseIdentity(sourceUrl) === databaseIdentity(targetUrl)) {
    throw new Error("Production and local database URLs resolve to the same database.");
  }
}

function databaseIdentity(connectionString: string) {
  const url = new URL(connectionString);
  const normalizedHost = url.hostname.toLowerCase().replace("-pooler.", ".");
  return [normalizedHost, url.port || "5432", url.pathname, url.username].join("|");
}

function normalizeConnectionString(connectionString: string) {
  const url = new URL(connectionString);
  const sslMode = url.searchParams.get("sslmode");
  if (["prefer", "require", "verify-ca"].includes(sslMode ?? "")) {
    url.searchParams.set("sslmode", "verify-full");
  }
  return url.toString();
}

function requiredValue(value: string | undefined, description: string) {
  const result = nonEmpty(value);
  if (!result) throw new Error(`Missing ${description}.`);
  return result;
}

function nonEmpty(value: string | undefined) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function parseArgs(argv: string[]) {
  let apply = false;
  let help = false;
  let email: string | undefined;

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--") continue;
    if (argument === "--apply") {
      apply = true;
      continue;
    }
    if (argument === "--help") {
      help = true;
      continue;
    }
    if (argument === "--email") {
      email = argv[index + 1];
      index += 1;
      if (!email || email.startsWith("--")) throw new Error("--email requires a value.");
      continue;
    }
    throw new Error(`Unknown option: ${argument}`);
  }

  return { apply, email, help };
}
