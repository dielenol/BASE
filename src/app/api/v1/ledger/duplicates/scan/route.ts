import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { scanLedgerDuplicateCandidates } from "@/modules/ledger/repository";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    return Response.json(await scanLedgerDuplicateCandidates(user.id));
  } catch (error) {
    return jsonError(error);
  }
}
