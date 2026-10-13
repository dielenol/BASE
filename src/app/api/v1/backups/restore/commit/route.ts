import { after } from "next/server";
import { z } from "zod";

import { jsonError, assertSameOrigin } from "@/lib/http";
import { PublicHttpError } from "@/lib/errors";
import { requireUser } from "@/modules/auth/session";
import { restoreEncryptedBackup } from "@/modules/backups/service";
import { reconcileStaleCalendars } from "@/modules/calendar/sync";
import { scheduleWorkerWake } from "@/modules/notifications/wake";

const MAX_BACKUP_BYTES = 50 * 1024 * 1024;

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    if (request.headers.get("x-restore-confirmation") !== "RESTORE") {
      throw new PublicHttpError(400, "RESTORE_CONFIRMATION_REQUIRED", "복원 확인 문구가 필요합니다.");
    }
    const expectedSha256 = z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .parse(request.headers.get("x-backup-preview-sha256"));
    const expectedCurrentRevision = z.string().regex(/^[a-f0-9]{64}$/).parse(request.headers.get("x-backup-preview-revision"));
    const ciphertext = await readBackup(request);
    const restored = await restoreEncryptedBackup(user.id, ciphertext, expectedSha256, expectedCurrentRevision);
    after(async () => {
      // Restore clears sync tokens/leases. Fetch a full remote snapshot while
      // preserving the paused restored intents until explicit confirmation.
      try { await reconcileStaleCalendars(user.id, 0); }
      finally { await scheduleWorkerWake(); }
    });
    return Response.json(restored);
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
