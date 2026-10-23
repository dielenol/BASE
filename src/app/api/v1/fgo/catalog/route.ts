import { jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { getFgoCatalog, parseFgoRegion } from "@/modules/fgo/atlas";

const headers = { "cache-control": "private, no-store" };

export async function GET(request: Request) {
  try {
    await requireUser();
    const region = parseFgoRegion(new URL(request.url).searchParams.get("region"));
    return Response.json(await getFgoCatalog(region), { headers });
  } catch (error) {
    const response = jsonError(error);
    response.headers.set("cache-control", headers["cache-control"]);
    return response;
  }
}
