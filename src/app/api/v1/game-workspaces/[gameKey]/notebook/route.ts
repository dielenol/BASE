import { revalidatePath } from "next/cache";

import { assertSameOrigin, jsonError, PublicHttpError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { getGameProfile } from "@/modules/game-hub/catalog";
import { ensureWorkspaceNotebook } from "@/modules/game-hub/notebooks";

export async function POST(request: Request, context: RouteContext<"/api/v1/game-workspaces/[gameKey]/notebook">) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { gameKey } = await context.params;
    const profile = getGameProfile(gameKey);
    if (!profile) throw new PublicHttpError(404, "GAME_WORKSPACE_NOT_FOUND", "게임 작업 공간을 찾을 수 없습니다.");
    const notebook = await ensureWorkspaceNotebook(user.id, profile.key);
    revalidatePath("/games/notebooks");
    revalidatePath("/knowledge");
    revalidatePath(`/games/workspaces/${profile.key}`);
    return Response.json({ notebook }, { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    return jsonError(error);
  }
}
