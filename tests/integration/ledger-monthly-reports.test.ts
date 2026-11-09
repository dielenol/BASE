import { randomUUID } from "node:crypto";

import { and, eq, inArray } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";

import { getDb, getPool } from "@/db/client";
import { ledgerEntries, ledgerMonthlyReports, users } from "@/db/schema";
import { createDefaultReport } from "@/modules/ledger/report-domain";
import { readMonthlyReports, saveMonthlyReport } from "@/modules/ledger/report-repository";

let ownerId: string;
let strangerId: string;
const createdUserIds = new Set<string>();
beforeEach(async () => {
  ownerId = randomUUID(); strangerId = randomUUID();
  await getDb().insert(users).values([ownerId, strangerId].map((id) => ({ id, email: `reports-${id}@life-os.test` })));
  createdUserIds.add(ownerId); createdUserIds.add(strangerId);
});
afterEach(async () => {
  if (createdUserIds.size) await getDb().delete(users).where(inArray(users.id, [...createdUserIds]));
  createdUserIds.clear();
});
afterAll(async () => {
  try { if (createdUserIds.size) await getDb().delete(users).where(inArray(users.id, [...createdUserIds])); }
  finally { await getPool().end(); }
});
const initial = (month = "2026-08") => ({ report: createDefaultReport(month), expectedRevision: null, expectedRevisionToken: null });

describe("independent manual monthly sharing reports", () => {
  it("isolates owners, months and years while preserving zero values and completion dates", async () => {
    const august = initial();
    august.report.rows[0].details = "직접 입력한 세부 내역";
    august.report.settledOn = "2026-09-14";
    august.report.sharedOn = "2026-09-15";
    const saved = await saveMonthlyReport(ownerId, august);
    expect(saved.report).toMatchObject({ ...august.report, revision: 1 });
    expect(saved.report.revisionToken).toMatch(/^[a-f0-9-]{36}$/);
    expect((await readMonthlyReports(strangerId, 2026)).reports).toEqual([]);
    await saveMonthlyReport(ownerId, initial("2026-09"));
    await saveMonthlyReport(ownerId, initial("2025-12"));
    await saveMonthlyReport(strangerId, initial());
    expect((await readMonthlyReports(ownerId, 2026)).reports.map((report) => report.month)).toEqual(["2026-08", "2026-09"]);
    expect((await readMonthlyReports(ownerId, 2025)).reports.map((report) => report.month)).toEqual(["2025-12"]);
    expect((await readMonthlyReports(strangerId, 2026)).reports).toHaveLength(1);
    await expect(saveMonthlyReport(strangerId, { ...august, expectedRevision: 1, expectedRevisionToken: saved.report.revisionToken })).rejects.toMatchObject({ status: 409 });
    expect((await readMonthlyReports(ownerId, 2026)).reports[0]).toEqual(saved.report);
  });

  it("rejects concurrent first saves and stale concurrent updates atomically", async () => {
    const input = initial();
    const first = await Promise.allSettled([saveMonthlyReport(ownerId, input), saveMonthlyReport(ownerId, input)]);
    expect(first.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(first.find((result) => result.status === "rejected")).toMatchObject({ reason: { status: 409, code: "REPORT_REVISION_CONFLICT" } });
    const saved = (await readMonthlyReports(ownerId, 2026)).reports[0];
    const update = { ...input, expectedRevision: saved.revision, expectedRevisionToken: saved.revisionToken, report: { ...input.report, salary: 3_000_000 } };
    const second = await Promise.allSettled([saveMonthlyReport(ownerId, update), saveMonthlyReport(ownerId, update)]);
    expect(second.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(second.find((result) => result.status === "rejected")).toMatchObject({ reason: { status: 409 } });
    const current = (await readMonthlyReports(ownerId, 2026)).reports[0];
    expect(current.revision).toBe(2);
    expect(current.salary).toBe(3_000_000);
    expect(current.revisionToken).not.toBe(saved.revisionToken);
    await expect(saveMonthlyReport(ownerId, input)).rejects.toMatchObject({ status: 409 });
  });

  it("rejects an old token after a same-revision restore or recreation", async () => {
    const input = initial();
    const { report: original } = await saveMonthlyReport(ownerId, input);
    const oldUpdate = { ...input, expectedRevision: 1, expectedRevisionToken: original.revisionToken };
    const ownerMonth = and(eq(ledgerMonthlyReports.userId, ownerId), eq(ledgerMonthlyReports.month, input.report.month));
    await getDb().update(ledgerMonthlyReports).set({ revisionToken: randomUUID() }).where(ownerMonth);
    await expect(saveMonthlyReport(ownerId, oldUpdate)).rejects.toMatchObject({ status: 409 });
    await getDb().delete(ledgerMonthlyReports).where(ownerMonth);
    const { report: recreated } = await saveMonthlyReport(ownerId, input);
    expect(recreated.revision).toBe(1);
    expect(recreated.revisionToken).not.toBe(original.revisionToken);
    await expect(saveMonthlyReport(ownerId, oldUpdate)).rejects.toMatchObject({ status: 409 });
  });

  it("never mutates actual ledger entries and rejects invalid data before saving", async () => {
    await getDb().insert(ledgerEntries).values({ id: `actual-${randomUUID()}`, userId: ownerId, title: "실제 원장", amount: 700_000, kind: "expense", cadence: "variable", category: "공용 생활비", date: "2026-08-20", repeat: "none", account: "실제 계좌" });
    const before = await getDb().select().from(ledgerEntries).where(eq(ledgerEntries.userId, ownerId));
    const input = initial();
    input.report.rows[0].amount = 9_000;
    await saveMonthlyReport(ownerId, input);
    expect(await getDb().select().from(ledgerEntries).where(eq(ledgerEntries.userId, ownerId))).toEqual(before);
    await expect(saveMonthlyReport(ownerId, { ...initial("2026-09"), report: { ...createDefaultReport("2026-09"), salary: -1 } })).rejects.toThrow();
    await expect(saveMonthlyReport(ownerId, { ...initial("2026-09"), report: { ...createDefaultReport("2026-09"), periodEnd: "2026-02-30" } })).rejects.toThrow();
    expect((await readMonthlyReports(ownerId, 2026)).reports).toHaveLength(1);
    await getDb().delete(users).where(eq(users.id, ownerId));
    expect(await getDb().select().from(ledgerMonthlyReports).where(eq(ledgerMonthlyReports.userId, ownerId))).toEqual([]);
  });
});
