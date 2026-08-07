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
    if (candidate.status === "stale") {
      throw new PublicHttpError(
        409,
        "LEDGER_DUPLICATE_CANDIDATE_STALE",
        "거래 내용이 변경되어 중복 후보를 자동으로 닫았습니다. 다시 검사해주세요.",
      );
    }
    return Response.json({ candidate });
  } catch (error) {
    return jsonError(error);
  }
}
