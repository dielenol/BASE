import "server-only";

import { get } from "@vercel/blob";
import { and, eq } from "drizzle-orm";

import { getDb } from "@/db/client";
import { backups } from "@/db/schema";
import { sha256 } from "@/lib/crypto";
import { requireEnv } from "@/lib/env";
import { PublicHttpError } from "@/lib/errors";

export async function downloadEncryptedBackup(userId: string, backupId: string) {
  const [backup] = await getDb().select().from(backups)
    .where(and(eq(backups.userId, userId), eq(backups.id, backupId))).limit(1);
  if (!backup) throw new PublicHttpError(404, "BACKUP_NOT_FOUND", "백업을 찾을 수 없습니다.");
  const blob = await get(backup.pathname, { access: "private", token: requireEnv("BLOB_READ_WRITE_TOKEN") });
  if (!blob || blob.statusCode !== 200) throw new PublicHttpError(404, "BACKUP_NOT_FOUND", "백업 파일을 찾을 수 없습니다.");
  const ciphertext = await new Response(blob.stream).text();
  if (sha256(ciphertext) !== backup.sha256) {
    throw new PublicHttpError(409, "BACKUP_INTEGRITY_MISMATCH", "백업 파일의 무결성을 확인할 수 없습니다.");
  }
  return { ciphertext, filename: `life-os-${backup.createdAt.toISOString().replace(/[:.]/g, "-")}.json.enc` };
}
