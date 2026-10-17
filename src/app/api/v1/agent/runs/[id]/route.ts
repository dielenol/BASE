import { z } from "zod";
import { jsonError } from "@/lib/http";
import { requireAgentBrowser } from "@/modules/agent-auth/http";
import { getAgentRun } from "@/modules/agent-runs/repository";

export async function GET(request: Request, context: RouteContext<"/api/v1/agent/runs/[id]">) {
  try {
    const user = await requireAgentBrowser(request);
    return Response.json({ run: await getAgentRun(user.id, z.uuid().parse((await context.params).id)) }, { headers: { "cache-control": "no-store" } });
  } catch (error) { return jsonError(error); }
}
