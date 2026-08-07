import { assertSameOrigin, jsonError, PublicHttpError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { resolveLedgerDuplicateCandidate } from "@/modules/ledger/repository";
import { ledgerDuplicateResolveSchema } from "@/modules/ledger/schemas";

export async function PATCH(
  request: Request,
  context: RouteContext<"/api/v1/ledger/duplicates/[candidateId]">,
) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { candidateId } = await context.params;
    const { action } = ledgerDuplicateResolveSchema.parse(await request.json());
    const candidate = await resolveLedgerDuplicateCandidate(user.id, candidateId, action);
    if (!candidate) {
      throw new PublicHttpError(
        404,
        "LEDGER_DUPLICATE_NOT_FOUND",
        "검토할 중복 후보를 찾을 수 없습니다.",
      );
    }
    return Response.json({ candidate });
  } catch (error) {
    return jsonError(error);
  }
}
