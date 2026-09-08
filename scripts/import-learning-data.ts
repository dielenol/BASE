import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";

import { parse } from "dotenv";
import { Client } from "pg";

import {
  assertDifferentDatabases,
  assertLegacySource,
  importLearningSnapshot,
  LearningImportError,
  listLearningOwners,
  parseImportDatabaseUrl,
  readLearningSnapshot,
} from "./lib/learning-import";

async function main() {
  const { values } = parseArgs({
    options: {
      "list-owners": { type: "boolean" },
      "source-owner": { type: "string" },
      "target-user": { type: "string" },
      "source-env": { type: "string" },
      "target-env": { type: "string" },
      apply: { type: "boolean" },
      "dry-run": { type: "boolean" },
      help: { type: "boolean" },
    },
    strict: true,
  });
  if (values.help) {
    console.log(`Learning import (dry-run by default; source transaction is always READ ONLY)
  pnpm exec tsx scripts/import-learning-data.ts --source-env /path/to/source/.env.local --list-owners
  pnpm exec tsx scripts/import-learning-data.ts --source-env /path/to/source/.env.local --target-env .env.local --source-owner LEGACY_ID --target-user LIFE_UUID
  Add --apply only after reviewing the owner mapping and counts. Import before opening /learning.
Environment alternative: LEARNING_SOURCE_DATABASE_URL and DATABASE_URL.
Existing destination learning data must exactly match a previous import; any difference aborts.
Only IDs, table counts, and a fingerprint are printed. No source data is deleted.`);
    return;
  }
  const sourceEnv = values["source-env"] ? parse(readFileSync(values["source-env"])) : {};
  const targetEnv = values["target-env"] ? parse(readFileSync(values["target-env"])) : {};
  const sourceUrl = values["source-env"]
    ? sourceEnv.DATABASE_URL
    : process.env.LEARNING_SOURCE_DATABASE_URL;
  const targetUrl = values["target-env"] ? targetEnv.DATABASE_URL : process.env.DATABASE_URL;
  if (!sourceUrl) throw new LearningImportError("SOURCE_DATABASE_URL_REQUIRED");
  parseImportDatabaseUrl(sourceUrl);
  if (values.apply && values["dry-run"]) throw new LearningImportError("CHOOSE_APPLY_OR_DRY_RUN");
  const listing = values["list-owners"] === true;
  if (listing && values.apply) throw new LearningImportError("LIST_CANNOT_APPLY");
  if (!listing && (!targetUrl || !values["source-owner"] || !values["target-user"]))
    throw new LearningImportError("EXPLICIT_SOURCE_OWNER_AND_TARGET_USER_REQUIRED");
  if (targetUrl) assertDifferentDatabases(sourceUrl, targetUrl);
  const source = new Client({
    connectionString: sourceUrl,
    application_name: "life-os-learning-import-readonly",
  });
  const target =
    !listing && targetUrl
      ? new Client({ connectionString: targetUrl, application_name: "life-os-learning-import" })
      : null;
  try {
    await source.connect();
    await source.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    await source.query("SET LOCAL TIME ZONE 'UTC'");
    await assertLegacySource(source);
    const owners = await listLearningOwners(source);
    if (listing) {
      console.log(JSON.stringify({ mode: "read_only", owners }, null, 2));
      return;
    }
    const snapshot = await readLearningSnapshot(source, values["source-owner"]!);
    await target!.connect();
    await target!.query("BEGIN ISOLATION LEVEL SERIALIZABLE");
    await target!.query("SET LOCAL TIME ZONE 'UTC'");
    const result = await importLearningSnapshot(
      target!,
      snapshot,
      values["target-user"]!,
      values.apply === true,
    );
    await target!.query(values.apply ? "COMMIT" : "ROLLBACK");
    console.log(
      JSON.stringify(
        {
          mode: values.apply ? "apply" : "dry_run",
          ...result,
          remainingSourceOwners: owners.filter(
            (owner) => owner.sourceOwnerId !== snapshot.sourceOwnerId,
          ),
        },
        null,
        2,
      ),
    );
  } finally {
    await source.query("ROLLBACK").catch(() => {});
    await target?.query("ROLLBACK").catch(() => {});
    await Promise.all([source.end().catch(() => {}), target?.end().catch(() => {})]);
  }
}

main().catch((error: unknown) => {
  // Driver errors may contain connection strings, SQL values, emails, or learner notes.
  console.error(
    error instanceof LearningImportError
      ? error.code
      : "LEARNING_IMPORT_FAILED: inspect connectivity/schema without sharing credentials or row contents",
  );
  process.exitCode = 1;
});
