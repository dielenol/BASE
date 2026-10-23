import { revalidatePath } from "next/cache";

import { PublicHttpError } from "@/lib/errors";
import { limbusCatalog } from "@/modules/limbus/catalog";
import { validateLimbusCatalogState } from "@/modules/limbus/validation";
import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { getLimbusWorkspace, saveLimbusWorkspace } from "@/modules/limbus/repository";
import { saveLimbusWorkspaceSchema } from "@/modules/limbus/workspace";

const headers = { "cache-control": "private, no-store" };

export async function GET() {
  try {
    const user = await requireUser();
    return Response.json(await getLimbusWorkspace(user.id), { headers });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PUT(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { state, expectedUpdatedAt } = saveLimbusWorkspaceSchema.parse(await request.json());
    const catalogError = validateLimbusCatalogState(state, limbusCatalog);
    if (catalogError) throw new PublicHttpError(400, "INVALID_LIMBUS_CATALOG_STATE", catalogError);
    const snapshot = await saveLimbusWorkspace(user.id, state, expectedUpdatedAt);
    revalidatePath("/games/workspaces/limbus-company");
    return Response.json(snapshot, { headers });
  } catch (error) {
    return jsonError(error);
  }
}
