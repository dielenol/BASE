import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { previewPlanning } from "@/modules/planning/repository";
import { planningPreviewSchema } from "@/modules/planning/schemas";
export async function POST(request: Request) {
  try { assertSameOrigin(request); const user = await requireUser(); const { mode } = planningPreviewSchema.parse(await request.json()); return Response.json({ preview: await previewPlanning(user.id, mode) }); }
  catch (error) { return jsonError(error); }
}
