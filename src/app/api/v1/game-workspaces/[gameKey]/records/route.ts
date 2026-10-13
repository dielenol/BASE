import { revalidatePath } from "next/cache";

import { assertSameOrigin, jsonError, PublicHttpError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { getGameProfile } from "@/modules/game-hub/catalog";
import { createGameRecord, listGameRecords, listGameRecordSummaries } from "@/modules/game-hub/repository";
import { createGameRecordSchema } from "@/modules/game-hub/schemas";

export async function GET(request: Request, context: RouteContext<"/api/v1/game-workspaces/[gameKey]/records">) {
  try {
    const user = await requireUser();
    const { gameKey } = await context.params;
    const profile = getGameProfile(gameKey);
    if (!profile) throw new PublicHttpError(404, "GAME_WORKSPACE_NOT_FOUND", "게임 작업 공간을 찾을 수 없습니다.");
    return Response.json({ records: await (new URL(request.url).searchParams.get("view") === "summary" ? listGameRecordSummaries(user.id, profile.key) : listGameRecords(user.id, profile.key)) }, { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request, context: RouteContext<"/api/v1/game-workspaces/[gameKey]/records">) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { gameKey } = await context.params;
    const profile = getGameProfile(gameKey);
    if (!profile) throw new PublicHttpError(404, "GAME_WORKSPACE_NOT_FOUND", "게임 작업 공간을 찾을 수 없습니다.");
    const input = createGameRecordSchema(profile).parse(await request.json());
    const record = await createGameRecord(user.id, profile.key, input);
    revalidatePath("/games");
    revalidatePath(`/games/workspaces/${profile.key}`);
    return Response.json({ record }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
