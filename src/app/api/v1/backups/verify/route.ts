import { assertSameOrigin, jsonError, PublicHttpError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { verifyEncryptedBackup } from "@/modules/backups/service";

const MAX_BACKUP_BYTES = 50 * 1024 * 1024;

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const declaredLength = Number(request.headers.get("content-length") ?? 0);
    if (declaredLength > MAX_BACKUP_BYTES) {
      throw new PublicHttpError(413, "BACKUP_TOO_LARGE", "백업 파일은 50MB 이하여야 합니다.");
    }
    const ciphertext = await request.text();
    if (Buffer.byteLength(ciphertext) > MAX_BACKUP_BYTES) {
      throw new PublicHttpError(413, "BACKUP_TOO_LARGE", "백업 파일은 50MB 이하여야 합니다.");
    }
    return Response.json(verifyEncryptedBackup(ciphertext, user.id));
  } catch (error) {
    return jsonError(error);
  }
}
