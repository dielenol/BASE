import { jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { getFgoBattle, parseFgoBattleQuery } from "@/modules/fgo/battle-data";

const headers = { "cache-control": "private, no-store" };
export async function GET(request: Request) {
  try {
    await requireUser();
    const { region, servantId, craftEssenceId } = parseFgoBattleQuery(new URL(request.url).searchParams);
    return Response.json(await getFgoBattle(region, servantId, craftEssenceId), { headers });
  } catch (error) { const response = jsonError(error); response.headers.set("cache-control", headers["cache-control"]); return response; }
}
