import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { saveCreditCardImportLink } from "@/modules/ledger/repository";
import { creditCardImportLinkSchema } from "@/modules/ledger/schemas";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = creditCardImportLinkSchema.parse(await request.json());
    return Response.json(await saveCreditCardImportLink(user.id, input));
  } catch (error) {
    return jsonError(error);
  }
}
