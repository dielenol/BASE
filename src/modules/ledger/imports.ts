import "server-only";

import { PublicHttpError } from "@/lib/errors";
import type { LedgerEntry } from "@/modules/ledger/domain";
import {
  hashLedgerImportFile,
  LEDGER_IMPORT_PARSER_VERSION,
} from "@/modules/ledger/import-identity";

export type LedgerImportSource = "hyundai-card" | "kb-bank";

export type LedgerImportBatch = {
  fileName: string;
  statementName: string;
  latestApprovedDate?: string;
  entries: LedgerEntry[];
  reconciliations: LedgerImportReconciliation[];
  fileHash?: string;
  parserVersion?: string;
};

export type LedgerImportReconciliation = {
  sourceKey: string;
  fingerprint: string;
  title: string;
  amount: number;
  date: string;
  reason: "cancelled" | "refunded";
};

const MAX_IMPORT_BYTES = 10 * 1024 * 1024;
const MAX_IMPORT_ENTRIES = 10_000;

export async function readLedgerImportForm(request: Request) {
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    throw new PublicHttpError(400, "INVALID_UPLOAD", "업로드 요청 형식이 올바르지 않습니다.");
  }

  const sourceValue = formData.get("source");
  const source: LedgerImportSource | null =
    sourceValue === "hyundai-card" || sourceValue === "kb-bank" ? sourceValue : null;
  const file = formData.get("file");
  if (!source) {
    throw new PublicHttpError(400, "INVALID_LEDGER_SOURCE", "가져오기 종류를 선택해주세요.");
  }
  if (!(file instanceof File)) {
    throw new PublicHttpError(400, "LEDGER_FILE_REQUIRED", "가져올 파일을 선택해주세요.");
  }
  if (file.size <= 0 || file.size > MAX_IMPORT_BYTES) {
    throw new PublicHttpError(400, "INVALID_LEDGER_FILE_SIZE", "10MB 이하 파일만 가져올 수 있습니다.");
  }
  assertAllowedExtension(source, file.name);

  const buffer = Buffer.from(await file.arrayBuffer());
  const parsed = await parseLedgerImport(source, buffer, file.name);
  const batch = {
    ...parsed,
    fileHash: hashLedgerImportFile(buffer),
    parserVersion: LEDGER_IMPORT_PARSER_VERSION,
  };
  if (batch.entries.length + batch.reconciliations.length > MAX_IMPORT_ENTRIES) {
    throw new PublicHttpError(
      400,
      "TOO_MANY_LEDGER_ENTRIES",
      "한 번에 10,000건 이하의 거래만 가져올 수 있습니다.",
    );
  }
  return { source, file, batch, formData };
}

async function parseLedgerImport(
  source: LedgerImportSource,
  buffer: Buffer,
  fileName: string,
) {
  try {
    if (source === "hyundai-card") {
      const { parseHyundaiCardStatement } = await import("@/modules/ledger/hyundai-card");
      return parseHyundaiCardStatement(buffer, fileName);
    }
    const { parseKbBankStatement } = await import("@/modules/ledger/kb-bank");
    return parseKbBankStatement(buffer, fileName);
  } catch (error) {
    throw new PublicHttpError(
      400,
      "LEDGER_IMPORT_PARSE_FAILED",
      error instanceof Error ? error.message : "거래내역 파일을 해석하지 못했습니다.",
    );
  }
}

function assertAllowedExtension(source: LedgerImportSource, fileName: string) {
  const extension = fileName.toLowerCase().split(".").pop();
  const allowed = source === "hyundai-card" ? ["html", "htm", "xls"] : ["xls", "xlsx"];
  if (!extension || !allowed.includes(extension)) {
    throw new PublicHttpError(
      400,
      "INVALID_LEDGER_FILE_TYPE",
      source === "hyundai-card"
        ? "현대카드 HTML 또는 XLS 파일을 선택해주세요."
        : "KB국민은행 XLS 또는 XLSX 파일을 선택해주세요.",
    );
  }
}
