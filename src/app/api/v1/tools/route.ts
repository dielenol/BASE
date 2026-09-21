import { revalidatePath } from "next/cache";
import { z } from "zod";

import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { createSideProject, deleteSideProject, updateSideProject } from "@/modules/tools/repository";
import { sideProjectInputSchema, sideProjectUpdateSchema } from "@/modules/tools/schemas";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const project = await createSideProject(user.id, sideProjectInputSchema.parse(await request.json()));
    revalidatePath("/tools"); return Response.json({ project }, { status: 201 });
  } catch (error) { return jsonError(error); }
}
export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { id, ...input } = sideProjectUpdateSchema.extend({ id: z.string().uuid() }).parse(await request.json());
    const project = await updateSideProject(user.id, id, input);
    revalidatePath("/tools"); return Response.json({ project });
  } catch (error) { return jsonError(error); }
}
export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { id, baseUpdatedAt } = z.object({ id: z.string().uuid(), baseUpdatedAt: z.string().datetime() }).parse(await request.json());
    await deleteSideProject(user.id, id, baseUpdatedAt);
    revalidatePath("/tools"); return Response.json({ ok: true });
  } catch (error) { return jsonError(error); }
}
