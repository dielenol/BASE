import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { reorderDocument } from "@/modules/knowledge/repository";
import { reorderDocumentSchema } from "@/modules/knowledge/schemas";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = reorderDocumentSchema.parse(await request.json());
    return Response.json({ document: await reorderDocument(user.id, input) });
  } catch (error) {
    return jsonError(error);
  }
}
