import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { applyLedgerClassificationRules } from "@/modules/ledger/repository";
import { ledgerClassificationApplySchema } from "@/modules/ledger/schemas";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { previewToken, includeLegacy } = ledgerClassificationApplySchema.parse(await request.json());
    const updatedIds = await applyLedgerClassificationRules(user.id, previewToken, includeLegacy);
    return Response.json({ updatedIds, updatedCount: updatedIds.length });
  } catch (error) {
    return jsonError(error);
  }
}
