import { z } from "zod";

import { jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { downloadEncryptedBackup } from "@/modules/backups/download";

export async function GET(_request: Request, context: RouteContext<"/api/v1/backups/[backupId]/download">) {
  try {
    const user = await requireUser();
    const { backupId } = z.object({ backupId: z.string().uuid() }).parse(await context.params);
    const { ciphertext, filename } = await downloadEncryptedBackup(user.id, backupId);
    return new Response(ciphertext, { headers: {
      "content-type": "application/octet-stream",
      "content-disposition": `attachment; filename="${filename}"`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    } });
  } catch (error) { return jsonError(error); }
}
