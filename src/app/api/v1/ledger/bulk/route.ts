import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { updateLedgerEntriesBulk } from "@/modules/ledger/repository";
import { ledgerBulkUpdateSchema } from "@/modules/ledger/schemas";

export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = ledgerBulkUpdateSchema.parse(await request.json());
    const updatedIds = await updateLedgerEntriesBulk(user.id, input.ids, input.patch);
    return Response.json({ updatedIds, updatedCount: updatedIds.length });
  } catch (error) {
    return jsonError(error);
  }
}
