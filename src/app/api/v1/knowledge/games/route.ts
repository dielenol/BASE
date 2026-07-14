import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { createGame, listKnowledge } from "@/modules/knowledge/repository";
import { gameSchema } from "@/modules/knowledge/schemas";

export async function GET() {
  try {
    const user = await requireUser();
    const knowledge = await listKnowledge(user.id);
    return Response.json({ games: knowledge.games });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = gameSchema.parse(await request.json());
    return Response.json({ game: await createGame(user.id, input) }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
