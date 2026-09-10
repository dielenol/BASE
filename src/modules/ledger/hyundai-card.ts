import "server-only";

import { createHash } from "node:crypto";

import * as cheerio from "cheerio";
import { XLSX } from "@/modules/ledger/xlsx";

import { CATEGORIES, type Category, type LedgerEntry } from "@/modules/ledger/domain";
import { buildLedgerImportIdentity } from "@/modules/ledger/import-identity";
import type { LedgerImportBatch } from "@/modules/ledger/imports";

const HEADER_LABELS = {
  approvedDate: "승인일",
  approvedTime: "승인시각",
  cardType: "카드종류",
  merchantName: "가맹점명",
  amount: "승인금액",
  usageType: "이용구분",
  installmentMonths: "할부개월",
  approvalNumber: "승인번호",
  canceledDate: "취소일",
  approvalStatus: "승인구분",
} as const;

type CellValue = string | number | boolean | null | undefined;
type SheetRow = CellValue[];

export function parseHyundaiCardStatement(
  buffer: Buffer,
  fileName: string,
): LedgerImportBatch {
  const rows = readStatementRows(buffer);
  const headerIndex = rows.findIndex((row) =>
    row.some((cell) => normalizeCell(cell) === HEADER_LABELS.approvedDate),
  );
  if (headerIndex < 0) throw new Error("현대카드 이용내역 헤더를 찾을 수 없습니다.");

  const columns = getColumnMap(rows[headerIndex].map(normalizeCell));
  const entries: LedgerEntry[] = [];
  const reconciliations: LedgerImportBatch["reconciliations"] = [];
  let latestApprovedDate: string | undefined;

  for (const row of rows.slice(headerIndex + 1)) {
    const approvedDate = parseKoreanDate(row[columns.approvedDate]);
    const merchantName = normalizeCell(row[columns.merchantName]);
    const signedAmount = parseAmount(row[columns.amount]);
    if (!approvedDate || !merchantName || signedAmount === null || signedAmount === 0) continue;
    const amount = Math.abs(signedAmount);

    const approvedTime = normalizeCell(row[columns.approvedTime]);
    const cardType = normalizeCell(row[columns.cardType]);
    const usageType = normalizeCell(row[columns.usageType]);
    const installmentMonths = normalizeCell(row[columns.installmentMonths]);
    const totalInstallmentMonths = parseInstallmentMonths(installmentMonths);
    const approvalNumber = normalizeApprovalNumber(row[columns.approvalNumber]);
    const sourceKey = [
      "hyundai-card",
      approvedDate,
      approvedTime,
      cardType,
      merchantName,
      amount,
      approvalNumber,
    ].join(":");
    const identity = buildLedgerImportIdentity({
      source: "hyundai-card",
      account: cardType,
      date: approvedDate,
      transactionTime: approvedTime,
      title: merchantName,
      amount,
      kind: "expense",
      nativeId: approvalNumber,
      summary: usageType,
    });

    latestApprovedDate =
      !latestApprovedDate || approvedDate > latestApprovedDate
        ? approvedDate
        : latestApprovedDate;
    const canceledDate = normalizeCell(row[columns.canceledDate]);
    const approvalStatus = normalizeCell(row[columns.approvalStatus]);
    const reconciliationReason =
      signedAmount < 0 || approvalStatus.includes("환불")
        ? "refunded"
        : (canceledDate && canceledDate !== "-") || approvalStatus.includes("취소")
          ? "cancelled"
          : null;
    if (reconciliationReason) {
      reconciliations.push({
        sourceKey,
        fingerprint: identity.fingerprint,
        title: merchantName,
        amount,
        date: approvedDate,
        reason: reconciliationReason,
      });
      continue;
    }
    const category = inferHyundaiCardCategory(merchantName);
    entries.push({
      id: createStableEntryId(sourceKey),
      title: merchantName,
      amount,
      kind: "expense",
      cadence: "variable",
      category,
      date: approvedDate,
      repeat: "none",
      account: cardType ? `현대카드 ${cardType}` : "현대카드",
      memo: buildMemo(approvedTime, usageType, installmentMonths, approvalNumber),
      settled: true,
      paymentMethod: "credit-card",
      aggregationStatus: "included",
      source: "hyundai-card",
      sourceKey,
      ...identity,
      canonicalMerchant: merchantName,
      classificationSource: "parser",
      classificationConfidence: category === "기타" ? 30 : 80,
      sourceFileName: fileName,
      installment:
        totalInstallmentMonths > 1
          ? { totalAmount: amount, totalMonths: totalInstallmentMonths }
          : undefined,
    });
  }

  if (entries.length === 0 && reconciliations.length === 0) {
    throw new Error("동기화할 현대카드 이용내역이 없습니다.");
  }
  return {
    fileName,
    statementName: buildStatementName(rows.slice(0, headerIndex)),
    latestApprovedDate,
    entries,
    reconciliations,
  };
}

function readStatementRows(buffer: Buffer): SheetRow[] {
  if (isBinaryWorkbook(buffer)) return readWorkbookRows(buffer);
  const html = decodeStatementText(buffer);
  if (/<(?:html|table|tr)\b/i.test(html)) return readHtmlTableRows(html);
  return readWorkbookRows(buffer);
}

function readHtmlTableRows(html: string): SheetRow[] {
  const $ = cheerio.load(html);
  const rows: SheetRow[] = [];
  $("tr").each((_, row) => {
    const cells: SheetRow = [];
    $(row)
      .children("th,td")
      .each((__, cell) => {
        const text = normalizeCell($(cell).text()).replace(/\s+/g, " ");
        const colspan = Math.max(1, Number($(cell).attr("colspan")) || 1);
        cells.push(text);
        for (let index = 1; index < colspan; index += 1) cells.push("");
      });
    if (cells.some((cell) => normalizeCell(cell))) rows.push(cells);
  });
  if (rows.length === 0) {
    throw new Error("HTML 테이블 형식의 현대카드 이용내역을 찾을 수 없습니다.");
  }
  return rows;
}

function readWorkbookRows(buffer: Buffer): SheetRow[] {
  const workbook = XLSX.read(buffer, { type: "buffer", raw: false });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) throw new Error("현대카드 이용내역 시트를 찾을 수 없습니다.");
  const rows = XLSX.utils.sheet_to_json<SheetRow>(workbook.Sheets[sheetName], {
    header: 1,
    defval: "",
    raw: false,
  });
  if (rows.length === 0) {
    throw new Error("현대카드 이용내역 표를 찾을 수 없습니다.");
  }
  return rows;
}

function isBinaryWorkbook(buffer: Buffer) {
  const isOle = buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]));
  const isZip = buffer.length >= 4 && buffer.subarray(0, 2).toString("ascii") === "PK";
  return isOle || isZip;
}

function decodeStatementText(buffer: Buffer) {
  const header = buffer.subarray(0, Math.min(buffer.length, 2_048)).toString("latin1");
  const declaresKoreanEncoding = /charset\s*=\s*["']?(?:euc-kr|cp949|ks_c_5601-1987)/i.test(header);
  const encodings = declaresKoreanEncoding ? ["euc-kr", "utf-8"] : ["utf-8", "euc-kr"];
  for (const encoding of encodings) {
    try {
      return new TextDecoder(encoding, { fatal: true }).decode(buffer);
    } catch {
      // Try the next encoding used by current and legacy exports.
    }
  }
  throw new Error("현대카드 이용내역 문자 인코딩을 해석할 수 없습니다.");
}

function getColumnMap(header: string[]) {
  const find = (label: string) => {
    const index = header.indexOf(label);
    if (index < 0) throw new Error(`${label} 컬럼을 찾을 수 없습니다.`);
    return index;
  };
  return {
    approvedDate: find(HEADER_LABELS.approvedDate),
    approvedTime: find(HEADER_LABELS.approvedTime),
    cardType: find(HEADER_LABELS.cardType),
    merchantName: find(HEADER_LABELS.merchantName),
    amount: find(HEADER_LABELS.amount),
    usageType: find(HEADER_LABELS.usageType),
    installmentMonths: find(HEADER_LABELS.installmentMonths),
    approvalNumber: find(HEADER_LABELS.approvalNumber),
    canceledDate: find(HEADER_LABELS.canceledDate),
    approvalStatus: find(HEADER_LABELS.approvalStatus),
  };
}

function buildStatementName(rows: SheetRow[]) {
  const title = rows
    .map((row) => normalizeCell(row.find((cell) => normalizeCell(cell))))
    .filter(Boolean)
    .join(" / ");
  return title || "현대카드 이용내역";
}

function buildMemo(
  approvedTime: string,
  usageType: string,
  installmentMonths: string,
  approvalNumber: string,
) {
  return [
    approvedTime ? `승인시각 ${approvedTime}` : "",
    usageType ? `이용구분 ${usageType}` : "",
    installmentMonths ? `할부 ${installmentMonths}개월` : "",
    approvalNumber ? `승인번호 ${approvalNumber}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

function inferHyundaiCardCategory(merchantName: string): Category {
  const normalized = merchantName.toLowerCase();
  if (/(티머니|지하철|버스|코레일|에스알|srt|ktx|카카오_?택시|택시_)/i.test(normalized)) {
    return CATEGORIES[4];
  }
  if (/(병원|의원|약국|치과|성형외과|의료)/i.test(normalized)) return CATEGORIES[7];
  if (/(통신|kt|skt|lg유플러스|인터넷|휴대폰)/i.test(normalized)) return CATEGORIES[6];
  if (/(커피|카페|메가mgc|더리터|식당|스시|샐러디|버터풀|음식|편의점)/i.test(normalized)) {
    return CATEGORIES[2];
  }
  if (/(구글플레이|넷플릭스|ott|영화|전시|도서|게임)/i.test(normalized)) {
    return CATEGORIES[11];
  }
  return CATEGORIES[CATEGORIES.length - 1];
}

function parseKoreanDate(value: CellValue) {
  const match = normalizeCell(value).match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
  return match
    ? `${match[1]}-${match[2].padStart(2, "0")}-${match[3].padStart(2, "0")}`
    : null;
}

function parseAmount(value: CellValue) {
  const amount = Number(normalizeCell(value).replace(/[^\d-]/g, ""));
  return Number.isFinite(amount) ? amount : null;
}

function parseInstallmentMonths(value: CellValue) {
  const months = Number(normalizeCell(value).replace(/[^\d]/g, ""));
  return Number.isFinite(months) && months > 0 ? months : 0;
}

function normalizeCell(value: CellValue) {
  return String(value ?? "").trim();
}

function normalizeApprovalNumber(value: CellValue) {
  return normalizeCell(value).replace(/^0+(?=\d)/, "");
}

function createStableEntryId(sourceKey: string) {
  return `hyundai-${createHash("sha256").update(sourceKey).digest("hex").slice(0, 16)}`;
}
