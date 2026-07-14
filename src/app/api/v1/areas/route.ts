import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { createArea, listAreas } from "@/modules/tasks/repository";
import { areaSchema } from "@/modules/tasks/schemas";

export async function GET() {
  try {
    const user = await requireUser();
    return Response.json({ areas: await listAreas(user.id) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = areaSchema.parse(await request.json());
    return Response.json({ area: await createArea(user.id, input) }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
