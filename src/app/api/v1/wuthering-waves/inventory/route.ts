import { assertSameOrigin, jsonError } from "@/lib/http";
import { readAgentBody } from "@/modules/agent-auth/http";
import { getWuwaInventory, saveWuwaInventory } from "@/modules/wuthering-waves/inventory-repository";
import { updateWuwaInventorySchema } from "@/modules/wuthering-waves/inventory-schemas";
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
    return Response.json({ inventory: await getWuwaInventory(user.id) }, { headers });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PUT(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = updateWuwaInventorySchema.parse(JSON.parse(await readAgentBody(request, 4_000_000)));
    return Response.json({ inventory: await saveWuwaInventory(user.id, input.state, input.expectedUpdatedAt) }, { headers });
  } catch (error) {
    return errorResponse(error);
  }
}
