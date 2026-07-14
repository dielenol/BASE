import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getDb, getPool } from "@/db/client";
import { ledgerEntries, ledgerSettings, users } from "@/db/schema";
import type { LedgerEntry } from "@/modules/ledger/domain";
import {
  commitLedgerImport,
  findExistingLedgerSourceKeys,
} from "@/modules/ledger/repository";

const email = `ledger-import-${randomUUID()}@life-os.local`;
let userId: string;

const sourceKey = `hyundai-card:test:${randomUUID()}`;
const entry: LedgerEntry = {
  id: `hyundai-${randomUUID()}`,
  title: "테스트 카페",
  amount: 12_000,
  kind: "expense",
  cadence: "variable",
  category: "기타",
  date: "2026-07-14",
  repeat: "none",
  account: "현대카드",
  settled: true,
  paymentMethod: "credit-card",
  aggregationStatus: "included",
  source: "hyundai-card",
  sourceKey,
  sourceFileName: "fixture.html",
};

beforeAll(async () => {
  const [user] = await getDb().insert(users).values({ email }).returning();
  userId = user.id;
  await getDb().insert(ledgerSettings).values({
    userId,
    key: "classificationRules",
    value: [
      {
        id: "rule-cafe",
        keyword: "카페",
        target: "title",
        kind: "expense",
        category: "개인 식비/카페",
        aggregationStatus: "review",
        createdAt: "2026-07-14T00:00:00.000Z",
      },
    ],
  });
});

afterAll(async () => {
  await getDb().delete(users).where(eq(users.id, userId));
  await getPool().end();
});

describe("ledger import transaction", () => {
  it("keeps preview lookup read-only and commits the same source key idempotently", async () => {
    const beforeCount = await getDb()
      .select({ id: ledgerEntries.id })
      .from(ledgerEntries)
      .where(eq(ledgerEntries.userId, userId));
    expect(await findExistingLedgerSourceKeys(userId, [sourceKey])).toEqual(new Set());
    const afterPreviewCount = await getDb()
      .select({ id: ledgerEntries.id })
      .from(ledgerEntries)
      .where(eq(ledgerEntries.userId, userId));
    expect(afterPreviewCount).toHaveLength(beforeCount.length);

    const batch = {
      fileName: "fixture.html",
      statementName: "현대카드 테스트",
      latestApprovedDate: "2026-07-14",
      entries: [entry],
    };
    const first = await commitLedgerImport(userId, "hyundai-card", batch);
    const second = await commitLedgerImport(userId, "hyundai-card", batch);
    expect(first).toMatchObject({ importedCount: 1, skippedCount: 0 });
    expect(second).toMatchObject({ importedCount: 0, skippedCount: 1 });

    const imported = await getDb()
      .select()
      .from(ledgerEntries)
      .where(eq(ledgerEntries.userId, userId));
    expect(imported).toHaveLength(1);
    expect(imported[0]).toMatchObject({
      category: "개인 식비/카페",
      aggregationStatus: "review",
      sourceKey,
    });
  });
});
