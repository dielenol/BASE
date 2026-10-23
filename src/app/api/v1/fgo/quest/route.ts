import { jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { getFgoQuest, parseFgoQuestQuery } from "@/modules/fgo/event-data";

const headers = { "cache-control": "private, no-store" };
export async function GET(request: Request) {
  try {
    await requireUser();
    const { region, id, phase } = parseFgoQuestQuery(new URL(request.url).searchParams);
    return Response.json(await getFgoQuest(region, id, phase), { headers });
  } catch (error) {
    const response = jsonError(error); response.headers.set("cache-control", headers["cache-control"]); return response;
  }
}
