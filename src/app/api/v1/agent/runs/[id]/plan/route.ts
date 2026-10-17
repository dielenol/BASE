import { z } from "zod";
import { jsonError } from "@/lib/http";
import { readAgentBody, requireAgentBrowser } from "@/modules/agent-auth/http";
import { createAgentPlan, listAgentPlans } from "@/modules/agent-plans/repository";

export async function GET(request: Request, context: RouteContext<"/api/v1/agent/runs/[id]/plan">) {
  try {
    const user = await requireAgentBrowser(request);
    return Response.json({ proposals: await listAgentPlans(user.id, z.uuid().parse((await context.params).id)) }, { headers: { "cache-control": "no-store" } });
  } catch (error) { return jsonError(error); }
}
export async function POST(request: Request, context: RouteContext<"/api/v1/agent/runs/[id]/plan">) {
  try {
    const user = await requireAgentBrowser(request, true);
    const input = z.object({ mode: z.enum(["current", "next"]) }).strict().parse(JSON.parse(await readAgentBody(request, 1024)));
    return Response.json({ proposal: await createAgentPlan(user.id, z.uuid().parse((await context.params).id), input) }, { status: 201, headers: { "cache-control": "no-store" } });
  } catch (error) { return jsonError(error); }
}
