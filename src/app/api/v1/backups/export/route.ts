import { jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { buildBackupEnvelope } from "@/modules/backups/service";

export async function GET() {
  try {
    const user = await requireUser();
    const envelope = await buildBackupEnvelope(user.id);
    const date = envelope.exportedAt.slice(0, 10);
    return new Response(JSON.stringify(envelope), {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="life-os-${date}.json"`,
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
