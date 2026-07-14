import { assertCronAuthorization, jsonError } from "@/lib/http";
import { runAllBackups } from "@/modules/backups/service";

export async function GET(request: Request) {
  try {
    assertCronAuthorization(request);
    return Response.json({ backups: await runAllBackups() });
  } catch (error) {
    return jsonError(error);
  }
}
