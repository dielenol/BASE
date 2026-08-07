import "server-only";

import { createHash } from "node:crypto";

import {
  normalizeMerchantKey,
  type EntryKind,
  type EntrySource,
  type LedgerEntry,
} from "@/modules/ledger/domain";

export const LEDGER_IMPORT_PARSER_VERSION = "2026-08-v4";

type IdentityInput = {
  source: Exclude<EntrySource, "manual">;
  account: string;
  date: string;
  transactionTime?: string;
  title: string;
  amount: number;
  kind: EntryKind;
  nativeId?: string;
  discriminator?: string;
  summary?: string;
  memo?: string;
};

export function buildLedgerImportIdentity(input: IdentityInput) {
  const merchantKey = normalizeMerchantKey(input.title);
  const normalizedAccount = normalizeIdentityText(input.account);
  const normalizedTime = normalizeTime(input.transactionTime);
  const normalizedNativeId = normalizeIdentityText(input.nativeId ?? "");
  const normalizedDiscriminator = normalizeIdentityText(input.discriminator ?? "");
  const normalizedSummary = normalizeIdentityText(input.summary ?? "");
  const normalizedMemo = normalizeIdentityText(input.memo ?? "");
  const exactIdentity = [
    input.source,
    normalizedAccount,
    input.date,
    normalizedTime,
    input.kind,
    Math.abs(Math.round(input.amount)),
    merchantKey,
    normalizedNativeId,
    normalizedDiscriminator,
    normalizedSummary,
    normalizedMemo,
  ].join("|");
  const fuzzyIdentity = [
    input.date,
    input.kind,
    Math.abs(Math.round(input.amount)),
    merchantKey,
  ].join("|");

  return {
    merchantKey,
    fingerprint: hashIdentity(exactIdentity),
    duplicateKey: hashIdentity(fuzzyIdentity),
  };
}

export function buildLedgerIdentityFromEntry(entry: LedgerEntry) {
  const source = entry.source === "hyundai-card" || entry.source === "kb-bank"
    ? entry.source
    : null;
  if (!source) {
    const merchantKey = entry.merchantKey || normalizeMerchantKey(entry.title);
    return {
      merchantKey,
      fingerprint: null,
      duplicateKey: hashIdentity([
        entry.date,
        entry.kind,
        Math.abs(Math.round(entry.amount)),
        merchantKey,
      ].join("|")),
    };
  }

  return buildLedgerImportIdentity({
    source,
    account: entry.account,
    date: entry.date,
    title: entry.canonicalMerchant || entry.title,
    amount: entry.amount,
    kind: entry.kind,
    nativeId: entry.sourceKey ?? undefined,
    memo: entry.memo ?? undefined,
  });
}

export function hashLedgerImportFile(buffer: Buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

function hashIdentity(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function normalizeIdentityText(value: string) {
  return value
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[,_-]/g, "");
}

function normalizeTime(value: string | undefined) {
  const match = value?.match(/(\d{1,2})\D*(\d{2})(?:\D*(\d{2}))?/);
  if (!match) return normalizeIdentityText(value ?? "");
  return `${match[1].padStart(2, "0")}:${match[2]}:${match[3] ?? "00"}`;
}
