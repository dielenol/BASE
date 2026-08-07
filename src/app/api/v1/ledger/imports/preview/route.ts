import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { readLedgerImportForm } from "@/modules/ledger/imports";
import { previewLedgerImport } from "@/modules/ledger/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { source, batch } = await readLedgerImportForm(request);
    const {
      entries: previewEntries,
      reconciledCount,
      pendingReconciliationCount,
    } = await previewLedgerImport(user.id, source, batch);
    const duplicateCount = previewEntries.filter((entry) => entry.duplicate).length;
    const ignoredCount = previewEntries.filter((entry) => entry.ignored).length;
    const suspectedDuplicateCount = previewEntries.filter(
      (entry) => entry.suspectedDuplicate,
    ).length;
    const reviewCount = previewEntries.filter(
      (entry) => entry.aggregationStatus === "review" || entry.suspectedDuplicate,
    ).length;

    return Response.json({
      preview: {
        source,
        fileName: batch.fileName,
        previewFileHash: batch.fileHash,
        statementName: batch.statementName,
        latestApprovedDate: batch.latestApprovedDate,
        totalCount: previewEntries.length,
        newCount: previewEntries.length - duplicateCount - ignoredCount,
        duplicateCount,
        suspectedDuplicateCount,
        ignoredCount,
        reconciliationCount: reconciledCount,
        pendingReconciliationCount,
        reviewCount,
        entries: previewEntries.slice(0, 500),
        omittedCount: Math.max(0, previewEntries.length - 500),
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
