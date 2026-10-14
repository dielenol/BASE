import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { careerIdSchema, caseSchema } from "@/modules/career/schemas";
import { updateCareerCase, deleteCareerCase } from "@/modules/career/repository";

export async function PATCH(request: Request, context: RouteContext<"/api/v1/career/cases/[caseId]">) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { caseId } = await context.params;
    careerIdSchema.parse(caseId);
    const input = caseSchema.parse(await request.json());
    return Response.json({ case: await updateCareerCase(user.id, caseId, input) }, { status: 200 });
  } catch (error) { return jsonError(error); }
}

export async function DELETE(request: Request, context: RouteContext<"/api/v1/career/cases/[caseId]">) {
  try { assertSameOrigin(request); const user = await requireUser(); const { caseId } = await context.params;
    careerIdSchema.parse(caseId);
    return Response.json({ case: await deleteCareerCase(user.id, caseId) });
  } catch (error) { return jsonError(error); }
}
