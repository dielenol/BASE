import { requireBackgroundBudget } from "@/lib/background-budget";
import { assertCronAuthorization, assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { runAllBackups, runEncryptedBackup } from "@/modules/backups/service";

export async function GET(request: Request) {
  try {
    assertCronAuthorization(request);
    await requireBackgroundBudget();
    return Response.json({ backups: await runAllBackups() });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    return Response.json({ backup: await runEncryptedBackup(user.id) }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
