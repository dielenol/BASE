import { readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";
import { Client } from "pg";

const fixture = readFileSync(
  new URL("../fixtures/ledger/hyundai-card-anonymized.html", import.meta.url),
);
const uploadName = "hyundai-card-api-e2e.html";

test("previews and commits the anonymized ledger fixture through the API", async ({ request }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "API flow only needs one browser project.");
  const databaseUrl = process.env.DATABASE_URL;
  const email = process.env.AUTH_DEV_EMAIL ?? process.env.ALLOWED_GOOGLE_EMAIL;
  expect(databaseUrl, "E2E database URL").toBeTruthy();
  expect(email, "E2E authenticated user email").toBeTruthy();

  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  const userResult = await client.query<{ id: string }>(
    "select id from users where lower(email) = lower($1) limit 1",
    [email],
  );
  const userId = userResult.rows[0]?.id;
  expect(userId, "E2E authenticated user row").toBeTruthy();

  try {
    await cleanupFixture(client, userId!);
    const beforeCount = await fixtureEntryCount(client, userId!);
    const previewResponse = await request.post("/api/v1/ledger/imports/preview", {
      multipart: {
        source: "hyundai-card",
        file: { name: uploadName, mimeType: "text/html", buffer: fixture },
      },
    });
    expect(previewResponse.status()).toBe(200);
    const { preview } = await previewResponse.json() as {
      preview: {
        newCount: number;
        ignoredCount: number;
        reconciliationCount: number;
        pendingReconciliationCount: number;
        previewFileHash: string;
        latestApprovedDate: string;
      };
    };
    expect(preview).toMatchObject({
      newCount: 1,
      ignoredCount: 1,
      reconciliationCount: 1,
      pendingReconciliationCount: 1,
      latestApprovedDate: "2026-08-06",
    });
    expect(preview.previewFileHash).toMatch(/^[a-f0-9]{64}$/);
    expect(await fixtureEntryCount(client, userId!)).toBe(beforeCount);

    const mismatchedCommit = await request.post("/api/v1/ledger/imports/commit", {
      multipart: {
        source: "hyundai-card",
        confirmed: "true",
        previewFileHash: "0".repeat(64),
        file: { name: uploadName, mimeType: "text/html", buffer: fixture },
      },
    });
    expect(mismatchedCommit.status()).toBe(409);
    expect(await fixtureEntryCount(client, userId!)).toBe(beforeCount);

    const commitResponse = await request.post("/api/v1/ledger/imports/commit", {
      multipart: {
        source: "hyundai-card",
        confirmed: "true",
        previewFileHash: preview.previewFileHash,
        file: { name: uploadName, mimeType: "text/html", buffer: fixture },
      },
    });
    expect(commitResponse.status()).toBe(201);
    const { sync } = await commitResponse.json() as {
      sync: {
        importedCount: number;
        ignoredCount: number;
        reconciledCount: number;
        pendingReconciliationCount: number;
        fileHash: string;
        parserVersion: string;
      };
    };
    expect(sync).toMatchObject({
      importedCount: 1,
      ignoredCount: 1,
      reconciledCount: 1,
      pendingReconciliationCount: 1,
      parserVersion: "2026-08-v4",
    });
    expect(sync.fileHash).toMatch(/^[a-f0-9]{64}$/);
    expect(await fixtureEntryCount(client, userId!)).toBe(1);

    const secondCommit = await request.post("/api/v1/ledger/imports/commit", {
      multipart: {
        source: "hyundai-card",
        confirmed: "true",
        previewFileHash: preview.previewFileHash,
        file: { name: uploadName, mimeType: "text/html", buffer: fixture },
      },
    });
    expect(secondCommit.status()).toBe(201);
    expect((await secondCommit.json()).sync).toMatchObject({
      importedCount: 0,
      skippedCount: 1,
      ignoredCount: 1,
    });
  } finally {
    if (userId) await cleanupFixture(client, userId);
    await client.end();
  }
});

async function fixtureEntryCount(client: Client, userId: string) {
  const result = await client.query<{ count: number }>(
    "select count(*)::int as count from ledger_entries where user_id = $1 and source_file_name = $2",
    [userId, uploadName],
  );
  return result.rows[0]?.count ?? 0;
}

async function cleanupFixture(client: Client, userId: string) {
  await client.query("delete from ledger_duplicate_candidates where user_id = $1 and (candidate_entry_id in (select id from ledger_entries where user_id = $1 and source_file_name = $2) or existing_entry_id in (select id from ledger_entries where user_id = $1 and source_file_name = $2))", [userId, uploadName]);
  await client.query("delete from ledger_classification_history where user_id = $1 and entry_id in (select id from ledger_entries where user_id = $1 and source_file_name = $2)", [userId, uploadName]);
  await client.query("delete from ledger_entries where user_id = $1 and source_file_name = $2", [userId, uploadName]);
  await client.query("delete from ledger_import_tombstones where user_id = $1 and title in ($2, $3)", [userId, "익명 취소상점", "익명 환불상점"]);
  await client.query("delete from card_syncs where user_id = $1 and file_name = $2", [userId, uploadName]);
}
