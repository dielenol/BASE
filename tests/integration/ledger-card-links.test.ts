import { randomUUID } from "node:crypto";

import { and, eq, inArray } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getDb, getPool } from "@/db/client";
import { creditCards, users } from "@/db/schema";
import { encryptSecret } from "@/lib/crypto";
import { buildBackupEnvelope, previewBackupRestore, restoreEncryptedBackup } from "@/modules/backups/service";
import type { CreditCard, LedgerEntry } from "@/modules/ledger/domain";
import { buildLedgerImportIdentity } from "@/modules/ledger/import-identity";
import type { LedgerImportBatch } from "@/modules/ledger/imports";
import { saveRecurringLink } from "@/modules/ledger/recurring-links";
import {
  commitLedgerImport, createCreditCard, createLedgerEntry, deleteCreditCard, deleteLedgerEntry,
  previewLedgerImport, readLedgerState, saveCreditCardImportLink,
  updateCreditCard, updateLedgerEntriesBulk, updateLedgerEntry,
} from "@/modules/ledger/repository";

const account = "현대카드 9***-****-****-111*";
const otherAccount = "현대카드 8***-****-****-333*";
let ownerId: string;
let strangerId: string;
const createdUserIds: string[] = [];

beforeEach(async () => {
  ownerId = randomUUID();
  strangerId = randomUUID();
  createdUserIds.push(ownerId, strangerId);
  await getDb().insert(users).values([ownerId, strangerId].map((id) => ({
    id, email: `card-links-${id}@life-os.test`,
  })));
});

afterEach(() => vi.unstubAllEnvs());

afterAll(async () => {
  await getDb().delete(users).where(inArray(users.id, createdUserIds));
  await getPool().end();
});

describe("Hyundai card import identities", () => {
  it("backfills exact observed identities without changing transaction identity or marking plans paid", async () => {
    const card = await createCard("네이버 현대카드", { monthlyTargetAmount: 300_000 });
    const imports = [importedEntry(), importedEntry(), importedEntry({ account: otherAccount })];
    await commitLedgerImport(ownerId, "hyundai-card", batch(imports));
    const plan = await createLedgerEntry(ownerId, fixedEntry());
    const before = await readState();

    expect(await saveCreditCardImportLink(ownerId, { account, creditCardId: card.id }))
      .toEqual({ updatedCount: 2, skippedCount: 0 });
    const after = await readState();
    expect(after.creditCards).toEqual([expect.objectContaining({
      id: card.id, importAccounts: [account], monthlyTargetAmount: 300_000,
    })]);
    for (const entry of imports.slice(0, 2)) {
      const previous = before.entries.find((row) => row.id === entry.id)!;
      expect(after.entries.find((row) => row.id === entry.id)).toMatchObject({
        creditCardId: card.id, cardPaymentDay: null, account,
        sourceKey: previous.sourceKey, fingerprint: previous.fingerprint, duplicateKey: previous.duplicateKey,
        amount: previous.amount, date: previous.date, settled: previous.settled,
      });
    }
    expect(after.entries.find((row) => row.id === imports[2].id)?.creditCardId).toBeNull();
    expect(after.entries.find((row) => row.id === plan.id)).toMatchObject({ creditCardId: null, settled: false });
    expect(await saveCreditCardImportLink(ownerId, { account, creditCardId: card.id }))
      .toEqual({ updatedCount: 0, skippedCount: 0 });
  });

  it("uses the alias for preview and future imports while unmatched numbers never use name fallback", async () => {
    await createCard("현대카드");
    const card = await createCard("네이버 현대카드");
    await commitLedgerImport(ownerId, "hyundai-card", batch([importedEntry()]));
    await saveCreditCardImportLink(ownerId, { account, creditCardId: card.id });
    const next = importedEntry();
    const unknown = importedEntry({ account: otherAccount });

    const preview = await previewLedgerImport(ownerId, "hyundai-card", batch([next, unknown]));
    expect(preview.entries[0]).toMatchObject({ creditCardId: card.id, cardPaymentDay: null });
    expect(preview.entries[1].creditCardId).toBeUndefined();
    expect((await readState()).entries).toHaveLength(1);
    await commitLedgerImport(ownerId, "hyundai-card", batch([next, unknown]));
    const state = await readState();
    expect(state.entries.find((row) => row.id === next.id)?.creditCardId).toBe(card.id);
    expect(state.entries.find((row) => row.id === unknown.id)?.creditCardId).toBeNull();
  });

  it("reassigns previous mappings, preserves unrelated explicit choices, and removes an alias idempotently", async () => {
    const original = await createCard("원래 카드");
    const next = await createCard("새 카드");
    const explicit = await createCard("별도 수동 카드");
    const imports = [importedEntry(), importedEntry()];
    await commitLedgerImport(ownerId, "hyundai-card", batch(imports));
    await saveCreditCardImportLink(ownerId, { account, creditCardId: original.id });
    await updateLedgerEntry(ownerId, imports[1].id, { creditCardId: explicit.id });

    expect(await saveCreditCardImportLink(ownerId, { account, creditCardId: next.id }))
      .toEqual({ updatedCount: 1, skippedCount: 1 });
    let state = await readState();
    expect(state.creditCards.find((card) => card.id === original.id)?.importAccounts).toEqual([]);
    expect(state.creditCards.find((card) => card.id === next.id)?.importAccounts).toEqual([account]);
    expect(state.entries.find((row) => row.id === imports[1].id)?.creditCardId).toBe(explicit.id);

    expect(await saveCreditCardImportLink(ownerId, { account, creditCardId: null }))
      .toEqual({ updatedCount: 1, skippedCount: 1 });
    expect(await saveCreditCardImportLink(ownerId, { account, creditCardId: null }))
      .toEqual({ updatedCount: 0, skippedCount: 1 });
    const later = importedEntry();
    await commitLedgerImport(ownerId, "hyundai-card", batch([later]));
    state = await readState();
    expect(state.creditCards.every((card) => card.importAccounts?.length === 0)).toBe(true);
    expect(state.entries.find((row) => row.id === later.id)?.creditCardId).toBeNull();
    expect(state.entries.find((row) => row.id === imports[0].id)?.creditCardId).toBeNull();
    expect(state.entries.find((row) => row.id === imports[1].id)?.creditCardId).toBe(explicit.id);
  });

  it("preserves explicit billing days in future imports before alias and name matching", async () => {
    const card = await createCard("명시 결제 카드");
    await commitLedgerImport(ownerId, "hyundai-card", batch([importedEntry()]));
    await saveCreditCardImportLink(ownerId, { account, creditCardId: card.id });
    const overrides = [
      importedEntry({ cardPaymentDay: 12 }),
      importedEntry({ account: card.name, cardPaymentDay: 13 }),
    ];
    const preview = await previewLedgerImport(ownerId, "hyundai-card", batch(overrides));
    for (const entry of overrides) {
      expect(preview.entries.find((row) => row.id === entry.id)).toMatchObject({ cardPaymentDay: entry.cardPaymentDay });
      expect(preview.entries.find((row) => row.id === entry.id)?.creditCardId).toBeUndefined();
    }
    await commitLedgerImport(ownerId, "hyundai-card", batch(overrides));
    const state = await readState();
    for (const entry of overrides) {
      expect(state.entries.find((row) => row.id === entry.id)).toMatchObject({
        creditCardId: null, cardPaymentDay: entry.cardPaymentDay, account: entry.account,
        fingerprint: entry.fingerprint, sourceKey: entry.sourceKey,
      });
    }
  });

  it("preserves explicit per-entry billing days during initial mapping, reassignment and removal", async () => {
    const original = await createCard("원래 카드");
    const next = await createCard("새 카드");
    const ordinary = importedEntry();
    const unlinkedOverride = importedEntry({ cardPaymentDay: 12 });
    const assignedOverride = importedEntry({ creditCardId: original.id, cardPaymentDay: 21 });
    await commitLedgerImport(ownerId, "hyundai-card", batch([ordinary, unlinkedOverride, assignedOverride]));
    const before = await readState();

    for (const creditCardId of [original.id, next.id, null]) {
      expect(await saveCreditCardImportLink(ownerId, { account, creditCardId }))
        .toEqual({ updatedCount: 1, skippedCount: 2 });
      const state = await readState();
      expect(state.entries.find((row) => row.id === ordinary.id)?.creditCardId).toBe(creditCardId);
      for (const entry of [unlinkedOverride, assignedOverride]) {
        const previous = before.entries.find((row) => row.id === entry.id)!;
        expect(state.entries.find((row) => row.id === entry.id)).toMatchObject({
          creditCardId: previous.creditCardId, cardPaymentDay: previous.cardPaymentDay,
          account: previous.account, sourceKey: previous.sourceKey,
          fingerprint: previous.fingerprint, duplicateKey: previous.duplicateKey,
          amount: previous.amount, date: previous.date, settled: previous.settled,
        });
      }
    }
  });

  it("checks both card and observed-account ownership atomically", async () => {
    const ownCard = await createCard("내 카드");
    const foreignCard = await createCard("다른 사용자 카드", {}, strangerId);
    await commitLedgerImport(strangerId, "hyundai-card", batch([importedEntry()]));

    await expect(saveCreditCardImportLink(ownerId, { account, creditCardId: foreignCard.id }))
      .rejects.toMatchObject({ status: 400, code: "CREDIT_CARD_NOT_FOUND" });
    await expect(saveCreditCardImportLink(ownerId, { account, creditCardId: ownCard.id }))
      .rejects.toMatchObject({ status: 404, code: "CARD_IMPORT_ACCOUNT_NOT_FOUND" });
    await createLedgerEntry(ownerId, fixedEntry({ account }));
    await expect(saveCreditCardImportLink(ownerId, { account, creditCardId: ownCard.id }))
      .rejects.toMatchObject({ status: 404, code: "CARD_IMPORT_ACCOUNT_NOT_FOUND" });
    expect((await readState()).creditCards[0].importAccounts).toEqual([]);
    expect((await readState(strangerId)).entries[0].creditCardId).toBeNull();
  });

  it("keeps imports and backfill consistent when mapping races a future import", async () => {
    const card = await createCard("동시성 카드");
    await commitLedgerImport(ownerId, "hyundai-card", batch([importedEntry()]));
    await Promise.all([
      saveCreditCardImportLink(ownerId, { account, creditCardId: card.id }),
      commitLedgerImport(ownerId, "hyundai-card", batch([importedEntry()])),
    ]);
    const state = await readState();
    expect(state.entries).toHaveLength(2);
    expect(state.entries.every((entry) => entry.creditCardId === card.id)).toBe(true);
    expect(state.creditCards[0].importAccounts).toEqual([account]);
  });

  it("serializes competing mappings without leaving two alias owners or split transactions", async () => {
    const cards = await Promise.all([createCard("첫 카드"), createCard("두 번째 카드")]);
    await commitLedgerImport(ownerId, "hyundai-card", batch([importedEntry(), importedEntry()]));
    await Promise.all(cards.map((card) => saveCreditCardImportLink(ownerId, { account, creditCardId: card.id })));
    const state = await readState();
    const mappedCards = state.creditCards.filter((card) => card.importAccounts?.includes(account));
    expect(mappedCards).toHaveLength(1);
    expect(state.entries.every((entry) => entry.creditCardId === mappedCards[0].id)).toBe(true);
  });

  it("rejects pre-existing ambiguous mappings without changing rows", async () => {
    const first = await createCard("첫 카드");
    const second = await createCard("두 번째 카드");
    await commitLedgerImport(ownerId, "hyundai-card", batch([importedEntry()]));
    await getDb().update(creditCards).set({ importAccounts: [account] }).where(and(
      eq(creditCards.userId, ownerId), inArray(creditCards.id, [first.id, second.id]),
    ));
    await expect(saveCreditCardImportLink(ownerId, { account, creditCardId: first.id }))
      .rejects.toMatchObject({ status: 409, code: "CREDIT_CARD_IMPORT_LINK_CONFLICT" });
    expect((await readState()).entries[0].creditCardId).toBeNull();
  });

  it("protects active import mappings from card deletion and allows clearing one after history deletion", async () => {
    const card = await createCard("삭제 검증 카드");
    const entry = importedEntry();
    await commitLedgerImport(ownerId, "hyundai-card", batch([entry]));
    await saveCreditCardImportLink(ownerId, { account, creditCardId: card.id });
    await deleteLedgerEntry(ownerId, entry.id);
    await expect(deleteCreditCard(ownerId, card.id)).rejects.toMatchObject({ code: "CREDIT_CARD_IN_USE" });
    expect(await saveCreditCardImportLink(ownerId, { account, creditCardId: null }))
      .toEqual({ updatedCount: 0, skippedCount: 0 });
    expect(await deleteCreditCard(ownerId, card.id)).toEqual({ id: card.id });
  });
});

describe("selected ledger card assignments", () => {
  it("changes selected plans and transactions together, preserves a valid recurring link, and keeps undefined values", async () => {
    const original = await createCard("원래 카드");
    const next = await createCard("옮길 카드");
    const plan = await createLedgerEntry(ownerId, fixedEntry({ creditCardId: original.id }));
    const actual = await createLedgerEntry(ownerId, importedEntry({
      title: plan.title, amount: plan.amount, date: plan.date, creditCardId: original.id,
    }));
    await saveRecurringLink(ownerId, { actualEntryId: actual.id, recurringEntryId: plan.id, occurrenceDate: plan.date, decision: "matched" });
    const ids = [plan.id, actual.id];
    expect(await updateLedgerEntriesBulk(ownerId, ids, { paymentMethod: "credit-card", creditCardId: next.id }))
      .toEqual(expect.arrayContaining(ids));
    await updateLedgerEntriesBulk(ownerId, ids, { category: "개인 생활비", creditCardId: undefined });
    let state = await readState();
    expect(state.entries.every((row) => row.creditCardId === next.id && row.cardPaymentDay === null)).toBe(true);
    expect(state.entries.find((row) => row.id === plan.id)).toMatchObject({ settled: false, account: plan.account, amount: plan.amount });
    expect(state.entries.find((row) => row.id === actual.id)).toMatchObject({
      recurringEntryId: plan.id, recurringDecision: "matched", account: actual.account, fingerprint: actual.fingerprint,
    });
    await updateLedgerEntriesBulk(ownerId, [actual.id], { paymentMethod: "credit-card", creditCardId: original.id });
    state = await readState();
    expect(state.entries.find((row) => row.id === actual.id)).toMatchObject({ creditCardId: original.id, recurringEntryId: null });
    await updateLedgerEntriesBulk(ownerId, ids, { paymentMethod: "credit-card", creditCardId: null });
    expect((await readState()).entries.every((row) => row.creditCardId === null)).toBe(true);
  });

  it("rejects foreign cards and mixed-owner entry selections before updating anything", async () => {
    const card = await createCard("내 카드");
    const foreignCard = await createCard("다른 사용자 카드", {}, strangerId);
    const own = await createLedgerEntry(ownerId, fixedEntry());
    const foreign = await createLedgerEntry(strangerId, fixedEntry());
    await expect(updateLedgerEntriesBulk(ownerId, [own.id], { paymentMethod: "credit-card", creditCardId: foreignCard.id }))
      .rejects.toMatchObject({ code: "CREDIT_CARD_NOT_FOUND" });
    await expect(updateLedgerEntriesBulk(ownerId, [own.id, foreign.id], { paymentMethod: "credit-card", creditCardId: card.id }))
      .rejects.toMatchObject({ status: 404, code: "ENTRY_NOT_FOUND" });
    await expect(updateLedgerEntriesBulk(ownerId, [own.id], { creditCardId: card.id }))
      .rejects.toMatchObject({ status: 400, code: "INVALID_CREDIT_CARD_ASSIGNMENT" });
    expect((await readState()).entries[0].creditCardId).toBeNull();
    expect((await readState(strangerId)).entries[0].creditCardId).toBeNull();
  });

  it("clears incompatible recurring links during identity reassignment", async () => {
    const original = await createCard("원래 카드");
    const next = await createCard("새 카드");
    const plan = await createLedgerEntry(ownerId, fixedEntry({ creditCardId: original.id }));
    const actual = await createLedgerEntry(ownerId, importedEntry({ title: plan.title, amount: plan.amount, date: plan.date }));
    await saveCreditCardImportLink(ownerId, { account, creditCardId: original.id });
    await saveRecurringLink(ownerId, { actualEntryId: actual.id, recurringEntryId: plan.id, occurrenceDate: plan.date, decision: "matched" });
    await saveCreditCardImportLink(ownerId, { account, creditCardId: next.id });
    expect((await readState()).entries.find((row) => row.id === actual.id))
      .toMatchObject({ creditCardId: next.id, recurringEntryId: null, recurringDecision: null });
  });
});

describe("card settings and backup integrity", () => {
  it("preserves omitted targets, supports explicit reset, and rejects ordinary alias injection", async () => {
    const injectedInput = { name: "내 카드", statementClosingDay: 14, paymentDay: 25, monthlyTargetAmount: 300_000, importAccounts: [account] };
    const card = await createCreditCard(ownerId, injectedInput);
    expect(card).toMatchObject({ monthlyTargetAmount: 300_000, importAccounts: [] });
    expect(await updateCreditCard(ownerId, card.id, { name: "별명 변경" }))
      .toMatchObject({ monthlyTargetAmount: 300_000, importAccounts: [] });
    const injectedPatch = { monthlyTargetAmount: 0, importAccounts: [account] };
    expect(await updateCreditCard(ownerId, card.id, injectedPatch))
      .toMatchObject({ monthlyTargetAmount: 0, importAccounts: [] });
    expect(await updateCreditCard(ownerId, card.id, { monthlyTargetAmount: null }))
      .toMatchObject({ monthlyTargetAmount: null, importAccounts: [] });
  });

  it("round-trips aliases and targets, rejects conflicting or invalid backups, and accepts legacy fields", async () => {
    vi.stubEnv("BACKUP_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
    const original = await createCard("원래 카드", { monthlyTargetAmount: 300_000 });
    const next = await createCard("다른 카드");
    await commitLedgerImport(ownerId, "hyundai-card", batch([importedEntry()]));
    await saveCreditCardImportLink(ownerId, { account, creditCardId: original.id });
    const envelope = await buildBackupEnvelope(ownerId);
    const ciphertext = encryptSecret(JSON.stringify(envelope), "BACKUP_ENCRYPTION_KEY");
    for (const invalidCard of [
      { ...envelope.data.creditCards[0], importAccounts: ["현대카드 4111-1111-1111-1111"] },
      { ...envelope.data.creditCards[0], importAccounts: null },
      { ...envelope.data.creditCards[0], monthlyTargetAmount: -1 },
    ]) {
      const invalid = { ...envelope, data: { ...envelope.data, creditCards: [invalidCard, envelope.data.creditCards[1]] } };
      await expect(previewBackupRestore(ownerId, encryptSecret(JSON.stringify(invalid), "BACKUP_ENCRYPTION_KEY")))
        .rejects.toMatchObject({ code: "INVALID_BACKUP_CREDIT_CARD" });
    }
    const conflict = { ...envelope, data: { ...envelope.data, creditCards: envelope.data.creditCards.map((card) => ({ ...card, importAccounts: [account] })) } };
    await expect(previewBackupRestore(ownerId, encryptSecret(JSON.stringify(conflict), "BACKUP_ENCRYPTION_KEY")))
      .rejects.toMatchObject({ code: "INVALID_BACKUP_CREDIT_CARD_LINK" });
    const legacy = { ...envelope, data: { ...envelope.data, creditCards: envelope.data.creditCards.map((card) => {
      const result: Record<string, unknown> = { ...card };
      delete result.importAccounts;
      delete result.monthlyTargetAmount;
      return result;
    }) } };
    expect((await previewBackupRestore(ownerId, encryptSecret(JSON.stringify(legacy), "BACKUP_ENCRYPTION_KEY"))).valid).toBe(true);

    await saveCreditCardImportLink(ownerId, { account, creditCardId: next.id });
    await updateCreditCard(ownerId, original.id, { monthlyTargetAmount: null });
    const preview = await previewBackupRestore(ownerId, ciphertext);
    await restoreEncryptedBackup(ownerId, ciphertext, preview.sha256);
    const state = await readState();
    expect(state.creditCards.find((card) => card.id === original.id))
      .toMatchObject({ importAccounts: [account], monthlyTargetAmount: 300_000 });
    expect(state.creditCards.find((card) => card.id === next.id)?.importAccounts).toEqual([]);
    expect(state.entries[0].creditCardId).toBe(original.id);
  });
});

function createCard(name: string, extra: Partial<Omit<CreditCard, "id" | "importAccounts">> = {}, userId = ownerId) {
  return createCreditCard(userId, { name, statementClosingDay: 14, paymentDay: 25, ...extra });
}

function fixedEntry(overrides: Partial<LedgerEntry> = {}): LedgerEntry {
  return {
    id: `fixed-${randomUUID()}`, title: "정기요금", amount: 10_000, date: "2026-09-05",
    kind: "expense", cadence: "fixed", category: "공용 고정지출", repeat: "monthly", occurrenceDay: 5,
    paymentMethod: "credit-card", account: "현대카드", cardPaymentDay: 14, settled: false,
    aggregationStatus: "included", source: "manual", ...overrides,
  };
}

function importedEntry(overrides: Partial<LedgerEntry> = {}): LedgerEntry {
  const id = `hyundai-${randomUUID()}`;
  const entry: LedgerEntry = {
    ...fixedEntry(), id, title: `동기화 ${id}`, cadence: "variable", repeat: "none", occurrenceDay: null,
    account, settled: true, cardPaymentDay: null, source: "hyundai-card", sourceKey: `hyundai-card:${id}`, ...overrides,
  };
  return { ...entry, ...buildLedgerImportIdentity({
    source: "hyundai-card", account: entry.account, date: entry.date, title: entry.title,
    amount: entry.amount, kind: entry.kind, nativeId: entry.sourceKey!,
  }) };
}

function batch(entries: LedgerEntry[]): LedgerImportBatch {
  return { fileName: "masked-hyundai.html", statementName: "카드 연결 검증", fileHash: randomUUID(),
    latestApprovedDate: "2026-09-05", entries, reconciliations: [] };
}

function readState(userId = ownerId) {
  return readLedgerState(userId, { includeClassificationSuggestions: false });
}
