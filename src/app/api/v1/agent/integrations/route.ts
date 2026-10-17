import { getServerEnv } from "@/lib/env";
import { jsonError } from "@/lib/http";
import { readAgentBody, requireAgentBrowser } from "@/modules/agent-auth/http";
import { createAgentIntegration, listAgentIntegrations } from "@/modules/agent-auth/integrations";

export async function GET(request: Request) {
  try {
    const user = await requireAgentBrowser(request);
    return Response.json({ integrations: await listAgentIntegrations(user.id), mcpUrl: new URL("/api/agent/mcp", getServerEnv().APP_URL).href }, { headers: { "cache-control": "no-store" } });
  } catch (error) { return jsonError(error); }
}
export async function POST(request: Request) {
  try {
    const user = await requireAgentBrowser(request, true);
    return Response.json(await createAgentIntegration(user.id, JSON.parse(await readAgentBody(request, 1024))), { status: 201, headers: { "cache-control": "no-store" } });
  } catch (error) { return jsonError(error); }
}
