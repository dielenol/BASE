import { jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { getFgoDetail, parseFgoDetailQuery } from "@/modules/fgo/atlas";

const headers = { "cache-control": "private, no-store" };

export async function GET(request: Request) {
  try {
    await requireUser();
    const { region, kind, id } = parseFgoDetailQuery(new URL(request.url).searchParams);
    return Response.json(await getFgoDetail(region, kind, id), { headers });
  } catch (error) {
    const response = jsonError(error);
    response.headers.set("cache-control", headers["cache-control"]);
    return response;
  }
}
