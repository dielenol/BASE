import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { previewLedgerClassificationRules } from "@/modules/ledger/repository";
import { ledgerClassificationPreviewSchema } from "@/modules/ledger/schemas";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { includeLegacy } = ledgerClassificationPreviewSchema.parse(await request.json());
    const preview = await previewLedgerClassificationRules(user.id, includeLegacy);
    return Response.json({ ...preview, changeCount: preview.changes.length });
  } catch (error) {
    return jsonError(error);
  }
}
