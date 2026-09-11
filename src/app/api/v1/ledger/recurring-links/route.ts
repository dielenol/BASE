import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { saveRecurringLink } from "@/modules/ledger/recurring-links";
import { ledgerRecurringLinkSchema } from "@/modules/ledger/schemas";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = ledgerRecurringLinkSchema.parse(await request.json());
    return Response.json(await saveRecurringLink(user.id, input));
  } catch (error) {
    return jsonError(error);
  }
}
