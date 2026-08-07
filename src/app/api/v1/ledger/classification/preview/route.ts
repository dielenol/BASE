import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { previewLedgerClassificationRules } from "@/modules/ledger/repository";
import { ledgerClassificationPreviewSchema } from "@/modules/ledger/schemas";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { includeProtected } = ledgerClassificationPreviewSchema.parse(await request.json());
    const changes = await previewLedgerClassificationRules(user.id, includeProtected);
    return Response.json({ changes, changeCount: changes.length });
  } catch (error) {
    return jsonError(error);
  }
}
