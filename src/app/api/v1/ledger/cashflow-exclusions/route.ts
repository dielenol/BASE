import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { updateCashflowExclusions } from "@/modules/ledger/repository";
import { cashflowExclusionChangeSchema } from "@/modules/ledger/schemas";
import { getDateKey } from "@/modules/tasks/domain";

export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const change = cashflowExclusionChangeSchema.parse(await request.json());
    const today = getDateKey(new Date(), user.timeZone);
    return Response.json({ exclusions: await updateCashflowExclusions(user.id, change, today) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const today = getDateKey(new Date(), user.timeZone);
    return Response.json({ exclusions: await updateCashflowExclusions(user.id, null, today) });
  } catch (error) {
    return jsonError(error);
  }
}
