import { assertSameOrigin, jsonError, PublicHttpError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { deleteLedgerEntry, updateLedgerEntry } from "@/modules/ledger/repository";
import { ledgerEntrySchema } from "@/modules/ledger/schemas";

export async function PATCH(
  request: Request,
  context: RouteContext<"/api/v1/ledger/[entryId]">,
) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { entryId } = await context.params;
    const input = ledgerEntrySchema.omit({ id: true }).partial().parse(await request.json());
    const entry = await updateLedgerEntry(user.id, entryId, input);
    if (!entry) throw new PublicHttpError(404, "ENTRY_NOT_FOUND", "원장 항목을 찾을 수 없습니다.");
    return Response.json({ entry });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(
  request: Request,
  context: RouteContext<"/api/v1/ledger/[entryId]">,
) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { entryId } = await context.params;
    const entry = await deleteLedgerEntry(user.id, entryId);
    if (!entry) throw new PublicHttpError(404, "ENTRY_NOT_FOUND", "원장 항목을 찾을 수 없습니다.");
    return Response.json(entry);
  } catch (error) {
    return jsonError(error);
  }
}
