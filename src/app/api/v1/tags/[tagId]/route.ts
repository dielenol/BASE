import { z } from "zod";
import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { deleteTag, updateTag } from "@/modules/tasks/repository";
import { tagSchema } from "@/modules/tasks/schemas";

type Context = { params: Promise<{ tagId: string }> };
export async function PATCH(request: Request, { params }: Context) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { tagId } = await params;
    return Response.json({ tag: await updateTag(user.id, z.string().uuid().parse(tagId), tagSchema.parse(await request.json())) });
  } catch (error) { return jsonError(error); }
}
export async function DELETE(request: Request, { params }: Context) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { tagId } = await params;
    await deleteTag(user.id, z.string().uuid().parse(tagId));
    return Response.json({ deleted: true });
  } catch (error) { return jsonError(error); }
}
