import { assertSameOrigin, jsonError, PublicHttpError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { deleteCreditCard, updateCreditCard } from "@/modules/ledger/repository";
import { creditCardSchema } from "@/modules/ledger/schemas";

const creditCardPatchSchema = creditCardSchema.partial().refine(
  (value) => Object.keys(value).length > 0,
  "변경할 카드 정보를 입력해주세요.",
);

export async function PATCH(
  request: Request,
  context: RouteContext<"/api/v1/ledger/credit-cards/[creditCardId]">,
) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { creditCardId } = await context.params;
    const input = creditCardPatchSchema.parse(await request.json());
    const creditCard = await updateCreditCard(user.id, creditCardId, input);
    if (!creditCard) {
      throw new PublicHttpError(404, "CREDIT_CARD_NOT_FOUND", "신용카드를 찾을 수 없습니다.");
    }
    return Response.json({ creditCard });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(
  request: Request,
  context: RouteContext<"/api/v1/ledger/credit-cards/[creditCardId]">,
) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { creditCardId } = await context.params;
    const deleted = await deleteCreditCard(user.id, creditCardId);
    if (!deleted) {
      throw new PublicHttpError(404, "CREDIT_CARD_NOT_FOUND", "신용카드를 찾을 수 없습니다.");
    }
    return Response.json(deleted);
  } catch (error) {
    return jsonError(error);
  }
}
