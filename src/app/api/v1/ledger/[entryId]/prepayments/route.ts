import { z } from "zod";

import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { loanPrepaymentSchema } from "@/modules/ledger/loan-prepayments";
import { addLoanPrepayment, deleteLoanPrepayment } from "@/modules/ledger/repository";
import { getDateKey } from "@/modules/tasks/domain";

const deletePrepaymentSchema = z.object({ id: z.string().uuid() });

export async function POST(request: Request, context: RouteContext<"/api/v1/ledger/[entryId]/prepayments">) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { entryId } = await context.params;
    const input = loanPrepaymentSchema.parse(await request.json());
    const entry = await addLoanPrepayment(user.id, entryId, input, getDateKey(new Date(), user.timeZone));
    return Response.json({ entry });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(request: Request, context: RouteContext<"/api/v1/ledger/[entryId]/prepayments">) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { entryId } = await context.params;
    const input = deletePrepaymentSchema.parse(await request.json());
    const entry = await deleteLoanPrepayment(user.id, entryId, input.id);
    return Response.json({ entry });
  } catch (error) {
    return jsonError(error);
  }
}
