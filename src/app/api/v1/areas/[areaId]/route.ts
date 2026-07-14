import { z } from "zod";

import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { archiveArea, updateArea } from "@/modules/tasks/repository";
import { areaSchema } from "@/modules/tasks/schemas";

export async function PATCH(
  request: Request,
  context: RouteContext<"/api/v1/areas/[areaId]">,
) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { areaId } = await context.params;
    const input = areaSchema.partial().extend({ restore: z.boolean().optional() }).parse(
      await request.json(),
    );
    return Response.json({ area: await updateArea(user.id, areaId, input) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(
  request: Request,
  context: RouteContext<"/api/v1/areas/[areaId]">,
) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { areaId } = await context.params;
    return Response.json({ area: await archiveArea(user.id, areaId) });
  } catch (error) {
    return jsonError(error);
  }
}
