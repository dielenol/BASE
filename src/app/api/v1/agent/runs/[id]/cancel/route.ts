import { z } from "zod";
import { jsonError } from "@/lib/http";
import { requireAgentBrowser } from "@/modules/agent-auth/http";
import { cancelAgentRun } from "@/modules/agent-runs/repository";

export async function POST(request: Request, context: RouteContext<"/api/v1/agent/runs/[id]/cancel">) {
  try {
    const user = await requireAgentBrowser(request, true);
    return Response.json({ run: await cancelAgentRun(user.id, z.uuid().parse((await context.params).id)) }, { headers: { "cache-control": "no-store" } });
  } catch (error) { return jsonError(error); }
}
