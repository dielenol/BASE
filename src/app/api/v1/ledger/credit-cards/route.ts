import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { createCreditCard, readCreditCards } from "@/modules/ledger/repository";
import { creditCardSchema } from "@/modules/ledger/schemas";

export async function GET() {
  try {
    const user = await requireUser();
    return Response.json({ creditCards: await readCreditCards(user.id) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = creditCardSchema.parse(await request.json());
    const creditCard = await createCreditCard(user.id, input);
    return Response.json({ creditCard }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
