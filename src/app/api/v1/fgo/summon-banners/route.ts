import { jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { getFgoSummonBanners, parseFgoSummonBannersQuery } from "@/modules/fgo/summon-advanced-data";

export async function GET(request: Request) {
  try {
    await requireUser();
    parseFgoSummonBannersQuery(new URL(request.url).searchParams);
    return Response.json(await getFgoSummonBanners(), { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    const response = jsonError(error);
    response.headers.set("cache-control", "private, no-store");
    return response;
  }
}
