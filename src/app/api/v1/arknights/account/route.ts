import { assertSameOrigin, jsonError } from "@/lib/http";
import { readAgentBody } from "@/modules/agent-auth/http";
import { getArknightsAccount, saveArknightsAccount } from "@/modules/arknights/repository";
import { updateArknightsAccountSchema } from "@/modules/arknights/schemas";
import { requireUser } from "@/modules/auth/session";

const headers = { "cache-control": "private, no-store" };

function errorResponse(error: unknown) {
  const response = jsonError(error);
  response.headers.set("cache-control", headers["cache-control"]);
  return response;
}

export async function GET() {
  try {
    const user = await requireUser();
    return Response.json({ account: await getArknightsAccount(user.id) }, { headers });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PUT(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = updateArknightsAccountSchema.parse(JSON.parse(await readAgentBody(request, 2_000_000)));
    return Response.json({ account: await saveArknightsAccount(user.id, input.state, input.expectedUpdatedAt) }, { headers });
  } catch (error) {
    return errorResponse(error);
  }
}
