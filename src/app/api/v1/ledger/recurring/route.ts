import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { changeLedgerRecurringOccurrence } from "@/modules/ledger/repository";
import { ledgerRecurringChangeSchema } from "@/modules/ledger/schemas";

export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = ledgerRecurringChangeSchema.parse(await request.json());
    return Response.json(await changeLedgerRecurringOccurrence(user.id, input));
  } catch (error) {
    return jsonError(error);
  }
}
