import { jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { searchLedgerEntries } from "@/modules/ledger/repository";
import { ledgerSearchSchema } from "@/modules/ledger/schemas";

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    const input = ledgerSearchSchema.parse(Object.fromEntries(new URL(request.url).searchParams));
    return Response.json(await searchLedgerEntries(user.id, input));
  } catch (error) { return jsonError(error); }
}
