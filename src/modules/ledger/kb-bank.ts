import "server-only";

import { createHash } from "node:crypto";

import { XLSX } from "@/modules/ledger/xlsx";

import {
  AGGREGATION_STATUS_LABELS,
  CATEGORIES,
  type Category,
  type EntryAggregationStatus,
  type EntryKind,
  type LedgerEntry,
} from "@/modules/ledger/domain";
import type { LedgerImportBatch } from "@/modules/ledger/imports";
import { buildLedgerImportIdentity } from "@/modules/ledger/import-identity";

const HEADER_LABELS = {
  transactionDateTime: "거래일시",
  summary: "적요",
  counterparty: "보낸분/받는분",
  memo: "송금메모",
  withdraw: "출금액",
  deposit: "입금액",
  balance: "잔액",
  branch: "거래점",
} as const;

type CellValue = string | number | boolean | null | undefined;
type SheetRow = CellValue[];

export function parseKbBankStatement(buffer: Buffer, fileName: string): LedgerImportBatch {
  const rows = readWorkbookRows(buffer);
  const headerIndex = rows.findIndex((row) =>
    row.some((cell) => normalizeCell(cell) === HEADER_LABELS.transactionDateTime),
  );
  if (headerIndex < 0) throw new Error("KB국민은행 거래내역 헤더를 찾을 수 없습니다.");

  const accountNumber = findMetadataValue(rows, "계좌번호") ?? "미지정";
  const columns = getColumnMap(rows[headerIndex].map(normalizeCell));
  const entries: LedgerEntry[] = [];
  let latestApprovedDate: string | undefined;

  for (const row of rows.slice(headerIndex + 1)) {
    const transactionDateTime = normalizeCell(row[columns.transactionDateTime]);
    const date = parseTransactionDate(transactionDateTime);
    if (!date) continue;

    const summary = normalizeCell(row[columns.summary]);
    const counterparty = normalizeCell(row[columns.counterparty]);
    const memo = normalizeCell(row[columns.memo]);
    const withdraw = parseAmount(row[columns.withdraw]);
    const deposit = parseAmount(row[columns.deposit]);
    const balance = normalizeCell(row[columns.balance]);
    const branch = normalizeCell(row[columns.branch]);
    const amount = withdraw > 0 ? withdraw : deposit;
    if (amount <= 0) continue;

    const kind: EntryKind = withdraw > 0 ? "expense" : "income";
    const classification = classifyKbTransaction({ kind, summary, counterparty, memo, branch });
    const title = counterparty || summary || "KB국민은행 거래";
    const sourceKey = [
      "kb-bank",
      accountNumber,
      transactionDateTime,
      summary,
      counterparty,
      memo,
      withdraw,
      deposit,
      balance,
    ].join(":");
    const identity = buildLedgerImportIdentity({
      source: "kb-bank",
      account: accountNumber,
      date,
      transactionTime: transactionDateTime,
      title,
      amount,
      kind,
      discriminator: [balance, branch].join("|"),
      summary,
      memo,
    });

    latestApprovedDate =
      !latestApprovedDate || date > latestApprovedDate ? date : latestApprovedDate;
    entries.push({
      id: createStableEntryId(sourceKey),
      title,
      amount,
      kind,
      cadence: "variable",
      category: classification.category,
      date,
      repeat: "none",
      account: `KB국민은행 ${accountNumber}`,
      memo: buildMemo(summary, memo, branch, balance, classification.aggregationStatus),
      settled: true,
      paymentMethod: "bank-account",
      aggregationStatus: classification.aggregationStatus,
      source: "kb-bank",
      sourceKey,
      ...identity,
      canonicalMerchant: title,
      classificationSource: "parser",
      classificationConfidence:
        classification.aggregationStatus === "review"
          ? 30
          : classification.category === "기타"
            ? 50
            : 80,
      sourceFileName: fileName,
    });
  }

  if (entries.length === 0) throw new Error("동기화할 KB국민은행 거래내역이 없습니다.");
  return {
    fileName,
    statementName: `KB국민은행 거래내역 / ${accountNumber}`,
    latestApprovedDate,
    entries,
    reconciliations: [],
  };
}

function readWorkbookRows(buffer: Buffer): SheetRow[] {
  const workbook = XLSX.read(buffer, { type: "buffer", raw: false });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) throw new Error("KB국민은행 거래내역 시트를 찾을 수 없습니다.");
  return XLSX.utils.sheet_to_json<SheetRow>(workbook.Sheets[sheetName], {
    header: 1,
    defval: "",
    raw: false,
  });
}

function getColumnMap(header: string[]) {
  const find = (label: string) => {
    const index = header.indexOf(label);
    if (index < 0) throw new Error(`${label} 컬럼을 찾을 수 없습니다.`);
    return index;
  };
  return {
    transactionDateTime: find(HEADER_LABELS.transactionDateTime),
    summary: find(HEADER_LABELS.summary),
    counterparty: find(HEADER_LABELS.counterparty),
    memo: find(HEADER_LABELS.memo),
    withdraw: find(HEADER_LABELS.withdraw),
    deposit: find(HEADER_LABELS.deposit),
    balance: find(HEADER_LABELS.balance),
    branch: find(HEADER_LABELS.branch),
  };
}

function classifyKbTransaction(input: {
  kind: EntryKind;
  summary: string;
  counterparty: string;
  memo: string;
  branch: string;
}): { aggregationStatus: EntryAggregationStatus; category: Category } {
  const text = `${input.summary} ${input.counterparty} ${input.memo} ${input.branch}`;
  if (input.kind === "expense" && /현대카드|카드대금|카드결제/.test(text)) {
    return { aggregationStatus: "excluded", category: CATEGORIES[CATEGORIES.length - 1] };
  }
  if (input.kind === "expense" && (/체크카드/.test(input.summary) || /KB카드/.test(text))) {
    return { aggregationStatus: "included", category: inferKbBankCategory(text) };
  }
  if (input.kind === "expense" && /충전|카카오페이|네이버페이|토스페이/.test(text)) {
    return { aggregationStatus: "review", category: CATEGORIES[CATEGORIES.length - 1] };
  }
  if (input.kind === "expense" && /CMS|대출이자|저축은행|대출/.test(text)) {
    return { aggregationStatus: "included", category: CATEGORIES[8] };
  }
  if (input.kind === "income" && /급여/.test(text)) {
    return { aggregationStatus: "included", category: CATEGORIES[CATEGORIES.length - 1] };
  }
  return { aggregationStatus: "review", category: CATEGORIES[CATEGORIES.length - 1] };
}

function inferKbBankCategory(text: string): Category {
  if (/교통|버스|지하철|택시|티머니|모빌리티/.test(text)) return CATEGORIES[4];
  if (/병원|의원|약국|치과|의료/.test(text)) return CATEGORIES[7];
  if (/통신|KT|SKT|LG/.test(text)) return CATEGORIES[6];
  if (/커피|카페|식당|푸드|배민|요기요|쿠팡이츠/.test(text)) return CATEGORIES[2];
  if (/구글|OTT|영화|게임|콘텐츠|빌링|이니시스/.test(text)) return CATEGORIES[11];
  return CATEGORIES[CATEGORIES.length - 1];
}

function buildMemo(
  summary: string,
  memo: string,
  branch: string,
  balance: string,
  aggregationStatus: EntryAggregationStatus,
) {
  return [
    summary ? `적요 ${summary}` : "",
    memo ? `송금메모 ${memo}` : "",
    branch ? `거래점 ${branch}` : "",
    balance ? `잔액 ${balance}` : "",
    `집계 ${AGGREGATION_STATUS_LABELS[aggregationStatus]}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

function findMetadataValue(rows: SheetRow[], label: string) {
  for (const row of rows) {
    const index = row.findIndex((cell) => normalizeCell(cell) === label);
    if (index >= 0) {
      const value = normalizeCell(row[index + 1]);
      if (value) return value;
    }
  }
  return null;
}

function parseTransactionDate(value: string) {
  const match = value.match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
  return match
    ? `${match[1]}-${match[2].padStart(2, "0")}-${match[3].padStart(2, "0")}`
    : null;
}

function parseAmount(value: CellValue) {
  const amount = Number(normalizeCell(value).replace(/[^\d-]/g, ""));
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

function normalizeCell(value: CellValue) {
  return String(value ?? "").replace(/\u3000/g, " ").trim();
}

function createStableEntryId(sourceKey: string) {
  return `kb-${createHash("sha256").update(sourceKey).digest("hex").slice(0, 16)}`;
}
