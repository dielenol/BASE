import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { createDocument } from "@/modules/knowledge/repository";
import { createDocumentSchema } from "@/modules/knowledge/schemas";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = createDocumentSchema.parse(await request.json());
    const document = await createDocument(user.id, input);
    return Response.json({ document }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
