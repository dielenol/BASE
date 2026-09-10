import { readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";
import { Client } from "pg";
import * as XLSX from "xlsx";

import type { LedgerEntry } from "../../src/modules/ledger/domain";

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

test("preserves Korean KB binary XLS transactions through preview, commit, reload, and duplicate prevention", async ({ request }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "API flow only needs one browser project.");
  const databaseUrl = process.env.DATABASE_URL;
  const email = process.env.AUTH_DEV_EMAIL ?? process.env.ALLOWED_GOOGLE_EMAIL;
  expect(databaseUrl, "E2E database URL").toBeTruthy();
  expect(email, "E2E authenticated user email").toBeTruthy();

  const fileName = "kb-bank-binary-api-e2e.xls";
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    ["계좌번호", "KB-BINARY-E2E"],
    ["거래일시", "적요", "보낸분/받는분", "송금메모", "출금액", "입금액", "잔액", "거래점"],
    ["2026.08.09 08:00:00", "체크카드", "KB 바이너리 식당", "점심 식사", "42,000", "", "958,000", "모바일"],
    ["2026.08.09 09:00:00", "급여", "KB 바이너리 회사", "8월 급여", "", "4,200,000", "5,158,000", "본점"],
    ["2026.08.09 10:00:00", "카드대금", "현대카드", "", "300,000", "", "4,858,000", "인터넷"],
  ]), "거래내역");
  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xls" }) as Buffer;
  expect(buffer.subarray(0, 8).toString("hex")).toBe("d0cf11e0a1b11ae1");
  const file = { name: fileName, mimeType: "application/vnd.ms-excel", buffer };
  const expectedEntries = [
    { title: "KB 바이너리 식당", amount: 42_000, kind: "expense", aggregationStatus: "included" },
    { title: "KB 바이너리 회사", amount: 4_200_000, kind: "income", aggregationStatus: "included" },
    { title: "현대카드", amount: 300_000, kind: "expense", aggregationStatus: "excluded" },
  ];
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  let userId: string | undefined;

  try {
    const userResult = await client.query<{ id: string }>(
      "select id from users where lower(email) = lower($1) limit 1",
      [email],
    );
    userId = userResult.rows[0]?.id;
    expect(userId, "E2E authenticated user row").toBeTruthy();
    await cleanupFixture(client, userId!, fileName);
    const previewResponse = await request.post("/api/v1/ledger/imports/preview", {
      multipart: { source: "kb-bank", file },
    });
    expect(previewResponse.status()).toBe(200);
    const { preview } = await previewResponse.json() as {
      preview: { previewFileHash: string; entries: LedgerEntry[] };
    };
    expect(preview).toMatchObject({
      newCount: 3,
      duplicateCount: 0,
      ignoredCount: 0,
      statementName: "KB국민은행 거래내역 / KB-BINARY-E2E",
      latestApprovedDate: "2026-08-09",
      entries: expectedEntries,
    });
    expect(preview.previewFileHash).toMatch(/^[a-f0-9]{64}$/);
    expect(await fixtureEntryCount(client, userId!, fileName)).toBe(0);

    const multipart = {
      source: "kb-bank",
      confirmed: "true",
      previewFileHash: preview.previewFileHash,
      file,
    };
    const commitResponse = await request.post("/api/v1/ledger/imports/commit", { multipart });
    expect(commitResponse.status()).toBe(201);
    expect((await commitResponse.json()).sync).toMatchObject({
      importedCount: 3,
      skippedCount: 0,
      fileHash: preview.previewFileHash,
      parserVersion: "2026-08-v4",
    });
    expect(await fixtureEntryCount(client, userId!, fileName)).toBe(3);

    const ledgerResponse = await request.get("/api/v1/ledger?month=2026-08");
    expect(ledgerResponse.status()).toBe(200);
    const { state } = await ledgerResponse.json() as { state: { entries: LedgerEntry[] } };
    const persisted = state.entries.filter((entry) => entry.sourceFileName === fileName);
    expect(persisted).toHaveLength(3);
    expect(persisted).toEqual(expect.arrayContaining(expectedEntries.map((entry) =>
      expect.objectContaining({ ...entry, source: "kb-bank", account: "KB국민은행 KB-BINARY-E2E" }),
    )));
    for (const entry of preview.entries) {
      expect(persisted.find((candidate) => candidate.id === entry.id)).toMatchObject({
        sourceKey: entry.sourceKey,
        fingerprint: entry.fingerprint,
        memo: entry.memo,
      });
    }

    const secondPreview = await request.post("/api/v1/ledger/imports/preview", {
      multipart: { source: "kb-bank", file },
    });
    expect(secondPreview.status()).toBe(200);
    expect((await secondPreview.json()).preview).toMatchObject({ newCount: 0, duplicateCount: 3 });
    const secondCommit = await request.post("/api/v1/ledger/imports/commit", { multipart });
    expect(secondCommit.status()).toBe(201);
    expect((await secondCommit.json()).sync).toMatchObject({ importedCount: 0, skippedCount: 3 });
    expect(await fixtureEntryCount(client, userId!, fileName)).toBe(3);
  } finally {
    if (userId) await cleanupFixture(client, userId, fileName);
    await client.end();
  }
});

test("decodes fixed CP949 BIFF5 bytes in the server-side KB upload preview", async ({ request }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "API flow only needs one browser project.");
  // The bytes are shared with the unit regression; do not initialize XLSX's codepage
  // table in the test process. The HTTP request must exercise the server bundle's reader.
  const buffer = Buffer.from(
    readFileSync(new URL("../fixtures/ledger/kb-bank-cp949-biff5.base64", import.meta.url), "utf8"),
    "base64",
  );
  const response = await request.post("/api/v1/ledger/imports/preview", {
    multipart: {
      source: "kb-bank",
      file: { name: "kb-cp949-biff5-api-e2e.xls", mimeType: "application/vnd.ms-excel", buffer },
    },
  });
  expect(response.status()).toBe(200);
  const { preview } = await response.json();
  expect(preview).toMatchObject({
    totalCount: 2,
    newCount: 2,
    statementName: "KB국민은행 거래내역 / CP949-TEST",
    latestApprovedDate: "2026-08-07",
    entries: [
      {
        title: "한글 카페",
        amount: 15_000,
        kind: "expense",
        aggregationStatus: "included",
        sourceKey: "kb-bank:CP949-TEST:2026.08.07 09:00:00:체크카드:한글 카페::15000:0:985,000",
      },
      { title: "한글 회사", amount: 4_000_000, kind: "income", aggregationStatus: "included" },
    ],
  });
  expect(preview.entries[1].memo).toContain("송금메모 8월 급여");
});

async function fixtureEntryCount(client: Client, userId: string, fileName = uploadName) {
  const result = await client.query<{ count: number }>(
    "select count(*)::int as count from ledger_entries where user_id = $1 and source_file_name = $2",
    [userId, fileName],
  );
  return result.rows[0]?.count ?? 0;
}

async function cleanupFixture(client: Client, userId: string, fileName = uploadName) {
  await client.query("delete from ledger_duplicate_candidates where user_id = $1 and (candidate_entry_id in (select id from ledger_entries where user_id = $1 and source_file_name = $2) or existing_entry_id in (select id from ledger_entries where user_id = $1 and source_file_name = $2))", [userId, fileName]);
  await client.query("delete from ledger_classification_history where user_id = $1 and entry_id in (select id from ledger_entries where user_id = $1 and source_file_name = $2)", [userId, fileName]);
  await client.query("delete from ledger_entries where user_id = $1 and source_file_name = $2", [userId, fileName]);
  if (fileName === uploadName) {
    await client.query("delete from ledger_import_tombstones where user_id = $1 and title in ($2, $3)", [userId, "익명 취소상점", "익명 환불상점"]);
  }
  await client.query("delete from card_syncs where user_id = $1 and file_name = $2", [userId, fileName]);
}
