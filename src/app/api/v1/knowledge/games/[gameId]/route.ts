import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { archiveGame, updateGame } from "@/modules/knowledge/repository";
import { updateGameSchema } from "@/modules/knowledge/schemas";

export async function PATCH(
  request: Request,
  context: RouteContext<"/api/v1/knowledge/games/[gameId]">,
) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { gameId } = await context.params;
    const input = updateGameSchema.parse(await request.json());
    return Response.json({ game: await updateGame(user.id, gameId, input) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(
  request: Request,
  context: RouteContext<"/api/v1/knowledge/games/[gameId]">,
) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { gameId } = await context.params;
    return Response.json({ game: await archiveGame(user.id, gameId) });
  } catch (error) {
    return jsonError(error);
  }
}
