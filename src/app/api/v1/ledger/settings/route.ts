import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { saveLedgerCashReserve, saveLedgerSettings } from "@/modules/ledger/repository";
import { ledgerCashReserveSchema, ledgerSettingsUpdateSchema } from "@/modules/ledger/schemas";

export async function PUT(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = ledgerSettingsUpdateSchema.parse(await request.json());
    return Response.json({ state: await saveLedgerSettings(user.id, input) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { cashReserve } = ledgerCashReserveSchema.parse(await request.json());
    return Response.json({ cashReserve: await saveLedgerCashReserve(user.id, cashReserve) });
  } catch (error) {
    return jsonError(error);
  }
}
