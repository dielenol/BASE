import { z } from "zod";
import { jsonError } from "@/lib/http";
import { readAgentBody, requireAgentBrowser } from "@/modules/agent-auth/http";
import { rejectAgentAction } from "@/modules/agent-actions/repository";

export async function POST(request: Request, context: RouteContext<"/api/v1/agent/actions/[id]/reject">) {
  try {
    const user = await requireAgentBrowser(request, true);
    const input = z.object({ expectedHash: z.string().regex(/^[a-f0-9]{64}$/) }).strict().parse(JSON.parse(await readAgentBody(request, 1024)));
    return Response.json({ action: await rejectAgentAction(user.id, z.uuid().parse((await context.params).id), input) }, { headers: { "cache-control": "no-store" } });
  } catch (error) { return jsonError(error); }
}
