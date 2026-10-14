import { jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { getCareerWorkspace } from "@/modules/career/repository";
export async function GET() {
  try { const user = await requireUser(); return Response.json(await getCareerWorkspace(user.id), { headers: { "cache-control": "private, no-store" } }); }
  catch (error) { return jsonError(error); }
}
