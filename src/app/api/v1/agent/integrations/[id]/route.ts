import { jsonError } from "@/lib/http";
import { requireAgentBrowser } from "@/modules/agent-auth/http";
import { revokeAgentIntegration } from "@/modules/agent-auth/integrations";

export async function DELETE(request: Request, context: RouteContext<"/api/v1/agent/integrations/[id]">) {
  try {
    const user = await requireAgentBrowser(request, true);
    await revokeAgentIntegration(user.id, (await context.params).id);
    return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
  } catch (error) { return jsonError(error); }
}
