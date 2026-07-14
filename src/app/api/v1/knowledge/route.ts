import { jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { listKnowledge } from "@/modules/knowledge/repository";

export async function GET() {
  try {
    const user = await requireUser();
    return Response.json(await listKnowledge(user.id));
  } catch (error) {
    return jsonError(error);
  }
}
