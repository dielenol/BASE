import { z } from "zod";
import { jsonError } from "@/lib/http";
import { requireAgentBrowser } from "@/modules/agent-auth/http";
import { getAgentEvents } from "@/modules/agent-runs/repository";

export async function GET(request: Request, context: RouteContext<"/api/v1/agent/runs/[id]/events">) {
  try {
    const user = await requireAgentBrowser(request);
    const after = z.coerce.number().int().min(0).max(1_000_000).parse(new URL(request.url).searchParams.get("after") ?? 0);
    return Response.json({ events: await getAgentEvents(user.id, z.uuid().parse((await context.params).id), after) }, { headers: { "cache-control": "no-store" } });
  } catch (error) { return jsonError(error); }
}
