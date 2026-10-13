import { jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { searchQuerySchema } from "@/modules/search/schemas";
import { searchWorkspacePage } from "@/modules/search/repository";

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    const { q, ...options } = searchQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams));
    return Response.json(await searchWorkspacePage(user.id, q, { ...options, timeZone: user.timeZone }), { headers: { "cache-control": "private, no-store" } });
  } catch (error) { return jsonError(error); }
}
