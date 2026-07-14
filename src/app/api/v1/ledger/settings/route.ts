import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { saveLedgerSettings } from "@/modules/ledger/repository";
import { ledgerSettingsSchema } from "@/modules/ledger/schemas";

export async function PUT(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = ledgerSettingsSchema.parse(await request.json());
    return Response.json({ state: await saveLedgerSettings(user.id, input) });
  } catch (error) {
    return jsonError(error);
  }
}
