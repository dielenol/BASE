import { jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { listKnowledge } from "@/modules/knowledge/repository";
import { knowledgeQuerySchema } from "@/modules/knowledge/schemas";

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    const url = new URL(request.url);
    const input = knowledgeQuerySchema.parse({
      q: url.searchParams.get("q") || undefined,
      gameId: url.searchParams.get("gameId") || undefined,
      type: url.searchParams.get("type") || undefined,
    });
    return Response.json(
      await listKnowledge(user.id, {
        query: input.q,
        gameId: input.gameId,
        type: input.type,
      }),
    );
  } catch (error) {
    return jsonError(error);
  }
}
