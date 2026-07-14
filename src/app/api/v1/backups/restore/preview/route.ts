import { jsonError, assertSameOrigin } from "@/lib/http";
import { PublicHttpError } from "@/lib/errors";
import { requireUser } from "@/modules/auth/session";
import { previewBackupRestore } from "@/modules/backups/service";

const MAX_BACKUP_BYTES = 50 * 1024 * 1024;

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const ciphertext = await readBackup(request);
    return Response.json(await previewBackupRestore(user.id, ciphertext));
  } catch (error) {
    return jsonError(error);
  }
}

async function readBackup(request: Request) {
  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_BACKUP_BYTES) {
    throw new PublicHttpError(413, "BACKUP_TOO_LARGE", "백업 파일은 50MB 이하여야 합니다.");
  }
  const ciphertext = await request.text();
  if (Buffer.byteLength(ciphertext) > MAX_BACKUP_BYTES) {
    throw new PublicHttpError(413, "BACKUP_TOO_LARGE", "백업 파일은 50MB 이하여야 합니다.");
  }
  return ciphertext;
}
