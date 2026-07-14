import { assertSameOrigin, jsonError, PublicHttpError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { readLedgerImportForm } from "@/modules/ledger/imports";
import { commitLedgerImport } from "@/modules/ledger/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { source, batch, formData } = await readLedgerImportForm(request);
    if (formData.get("confirmed") !== "true") {
      throw new PublicHttpError(
        400,
        "LEDGER_IMPORT_CONFIRMATION_REQUIRED",
        "미리보기 확인 후 가져오기를 확정해주세요.",
      );
    }

    const sync = await commitLedgerImport(user.id, source, batch);
    return Response.json({ sync }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
