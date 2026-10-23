import { jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { getFgoEvent, getFgoEventCe, parseFgoEventQuery } from "@/modules/fgo/event-data";

const headers = { "cache-control": "private, no-store" };
export async function GET(request: Request) {
  try {
    await requireUser();
    const { region, id, equipId } = parseFgoEventQuery(new URL(request.url).searchParams);
    return Response.json(equipId ? await getFgoEventCe(region, id, equipId) : await getFgoEvent(region, id), { headers });
  } catch (error) {
    const response = jsonError(error); response.headers.set("cache-control", headers["cache-control"]); return response;
  }
}
