import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { deleteAvailableItem, readAvailableItems, resolveAvailableItem, saveAvailableItem } from "@/modules/ledger/repository";
import { availableItemResolutionSchema, availableItemSchema } from "@/modules/ledger/schemas";

type Context = { params: Promise<{ itemId: string }> };

export async function PUT(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { itemId } = await context.params;
    await saveAvailableItem(user.id, itemId, availableItemSchema.parse(await request.json()));
    return Response.json({ items: await readAvailableItems(user.id) });
  } catch (error) { return jsonError(error); }
}

export async function PATCH(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { itemId } = await context.params;
    const result = await resolveAvailableItem(user.id, itemId, availableItemResolutionSchema.parse(await request.json()));
    return Response.json({ items: await readAvailableItems(user.id), entry: result.entry });
  } catch (error) { return jsonError(error); }
}

export async function DELETE(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { itemId } = await context.params;
    return Response.json(await deleteAvailableItem(user.id, itemId));
  } catch (error) { return jsonError(error); }
}
