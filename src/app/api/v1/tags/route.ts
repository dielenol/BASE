import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { createTag, listTags } from "@/modules/tasks/repository";
import { tagSchema } from "@/modules/tasks/schemas";

export async function GET() {
  try {
    const user = await requireUser();
    return Response.json({ tags: await listTags(user.id) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = tagSchema.parse(await request.json());
    return Response.json({ tag: await createTag(user.id, input) }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
