import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { applyClassificationRulesToEntries } from "@/modules/ledger/domain";
import { readLedgerImportForm } from "@/modules/ledger/imports";
import {
  findExistingLedgerSourceKeys,
  readLedgerState,
} from "@/modules/ledger/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { source, batch } = await readLedgerImportForm(request);
    const state = await readLedgerState(user.id);
    const entries = applyClassificationRulesToEntries(batch.entries, state.classificationRules);
    const existingKeys = await findExistingLedgerSourceKeys(
      user.id,
      entries.flatMap((entry) => (entry.sourceKey ? [entry.sourceKey] : [])),
    );
    const seenKeys = new Set<string>();
    const previewEntries = entries.map((entry) => {
      const sourceKey = entry.sourceKey ?? entry.id;
      const duplicate = existingKeys.has(sourceKey) || seenKeys.has(sourceKey);
      seenKeys.add(sourceKey);
      return { ...entry, duplicate };
    });
    const duplicateCount = previewEntries.filter((entry) => entry.duplicate).length;
    const reviewCount = previewEntries.filter(
      (entry) => entry.aggregationStatus === "review",
    ).length;

    return Response.json({
      preview: {
        source,
        fileName: batch.fileName,
        statementName: batch.statementName,
        latestApprovedDate: batch.latestApprovedDate,
        totalCount: entries.length,
        newCount: entries.length - duplicateCount,
        duplicateCount,
        reviewCount,
        entries: previewEntries.slice(0, 500),
        omittedCount: Math.max(0, previewEntries.length - 500),
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
