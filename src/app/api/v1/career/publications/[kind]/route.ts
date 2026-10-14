import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { publicationKindSchema, revokeCareerPublication } from "@/modules/career/publication";
export async function DELETE(request: Request, context: { params: Promise<{ kind: string }> }) {
  try { assertSameOrigin(request); const user = await requireUser(); const { kind } = await context.params; await revokeCareerPublication(user.id, publicationKindSchema.parse(kind)); return Response.json({ revoked: true }); }
  catch (error) { return jsonError(error); }
}
