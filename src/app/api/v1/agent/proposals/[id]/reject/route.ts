import { z } from "zod";
import { jsonError } from "@/lib/http";
import { requireAgentBrowser } from "@/modules/agent-auth/http";
import { rejectAgentPlan } from "@/modules/agent-plans/repository";

export async function POST(request: Request, context: RouteContext<"/api/v1/agent/proposals/[id]/reject">) {
  try {
    const user = await requireAgentBrowser(request, true);
    return Response.json({ proposal: await rejectAgentPlan(user.id, z.uuid().parse((await context.params).id)) }, { headers: { "cache-control": "no-store" } });
  } catch (error) { return jsonError(error); }
}
