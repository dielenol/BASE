import { assertSameOrigin, jsonError, PublicHttpError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { restoreLedgerImportTombstone } from "@/modules/ledger/repository";

export async function DELETE(
  request: Request,
  context: RouteContext<"/api/v1/ledger/tombstones/[tombstoneId]">,
) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { tombstoneId } = await context.params;
    const restored = await restoreLedgerImportTombstone(user.id, tombstoneId);
    if (!restored) {
      throw new PublicHttpError(
        404,
        "LEDGER_TOMBSTONE_NOT_FOUND",
        "복원할 무시 기록을 찾을 수 없습니다.",
      );
    }
    if (!restored.restored) {
      throw new PublicHttpError(
        409,
        "LEDGER_RECONCILIATION_RESTORE_BLOCKED",
        "취소·환불 정합성 기록은 일반 무시 기록처럼 복원할 수 없습니다.",
      );
    }
    return Response.json({ restored });
  } catch (error) {
    return jsonError(error);
  }
}
