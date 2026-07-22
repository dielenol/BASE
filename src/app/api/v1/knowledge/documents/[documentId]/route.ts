import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import {
  deleteDocument,
  getKnowledgeDocument,
  updateDocument,
} from "@/modules/knowledge/repository";
import { updateDocumentSchema } from "@/modules/knowledge/schemas";

export async function GET(
  _request: Request,
  context: RouteContext<"/api/v1/knowledge/documents/[documentId]">,
) {
  try {
    const user = await requireUser();
    const { documentId } = await context.params;
    const document = await getKnowledgeDocument(user.id, documentId, { includeDeleted: true });
    if (!document) return Response.json({ error: "DOCUMENT_NOT_FOUND" }, { status: 404 });
    return Response.json({ document });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(
  request: Request,
  context: RouteContext<"/api/v1/knowledge/documents/[documentId]">,
) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { documentId } = await context.params;
    const input = updateDocumentSchema.parse(await request.json());
    return Response.json({ document: await updateDocument(user.id, documentId, input) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(
  request: Request,
  context: RouteContext<"/api/v1/knowledge/documents/[documentId]">,
) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { documentId } = await context.params;
    return Response.json(await deleteDocument(user.id, documentId));
  } catch (error) {
    return jsonError(error);
  }
}
