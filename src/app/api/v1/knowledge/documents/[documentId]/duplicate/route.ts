import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { duplicateDocument } from "@/modules/knowledge/repository";

export async function POST(
  request: Request,
  context: RouteContext<"/api/v1/knowledge/documents/[documentId]/duplicate">,
) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { documentId } = await context.params;
    const document = await duplicateDocument(user.id, documentId);
    return Response.json({ document }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
