import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { careerIdSchema, updateApplicationSchema } from "@/modules/career/schemas";
import { updateCareerApplication } from "@/modules/career/repository";

export async function PATCH(request: Request, context: RouteContext<"/api/v1/career/applications/[applicationId]">) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { applicationId } = await context.params;
    careerIdSchema.parse(applicationId);
    const input = updateApplicationSchema.parse(await request.json());
    return Response.json({ application: await updateCareerApplication(user.id, applicationId, input) }, { status: 200 });
  } catch (error) { return jsonError(error); }
}
