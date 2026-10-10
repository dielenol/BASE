import { revalidatePath } from "next/cache";

import { assertSameOrigin, jsonError, PublicHttpError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { getGameProfile } from "@/modules/game-hub/catalog";
import { deleteGameRecord, updateGameRecord } from "@/modules/game-hub/repository";
import { createGameRecordUpdateSchema, deleteGameRecordSchema, gameRecordIdSchema } from "@/modules/game-hub/schemas";

type Context = RouteContext<"/api/v1/game-workspaces/[gameKey]/records/[recordId]">;

export async function PATCH(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { gameKey, recordId } = await context.params;
    const profile = getGameProfile(gameKey);
    if (!profile) throw new PublicHttpError(404, "GAME_WORKSPACE_NOT_FOUND", "게임 작업 공간을 찾을 수 없습니다.");
    const id = gameRecordIdSchema.parse(recordId);
    const { expectedUpdatedAt, ...input } = createGameRecordUpdateSchema(profile).parse(await request.json());
    const record = await updateGameRecord(user.id, profile.key, id, input, expectedUpdatedAt);
    revalidatePath("/games");
    revalidatePath(`/games/workspaces/${profile.key}`);
    return Response.json({ record });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { gameKey, recordId } = await context.params;
    const profile = getGameProfile(gameKey);
    if (!profile) throw new PublicHttpError(404, "GAME_WORKSPACE_NOT_FOUND", "게임 작업 공간을 찾을 수 없습니다.");
    const id = gameRecordIdSchema.parse(recordId);
    const { expectedUpdatedAt } = deleteGameRecordSchema.parse(await request.json());
    await deleteGameRecord(user.id, profile.key, id, expectedUpdatedAt);
    revalidatePath("/games");
    revalidatePath(`/games/workspaces/${profile.key}`);
    return Response.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
