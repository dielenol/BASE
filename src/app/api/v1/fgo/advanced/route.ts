import { jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { getFgoAdvanced, parseFgoAdvancedQuery } from "@/modules/fgo/advanced-data";

export async function GET(request: Request) {
  try {
    await requireUser();
    const { region } = parseFgoAdvancedQuery(new URL(request.url).searchParams);
    return Response.json(await getFgoAdvanced(region), { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    const response = jsonError(error);
    response.headers.set("cache-control", "private, no-store");
    return response;
  }
}
