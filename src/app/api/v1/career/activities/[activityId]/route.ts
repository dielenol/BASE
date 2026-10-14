import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { careerIdSchema, updateActivitySchema } from "@/modules/career/schemas";
import { updateCareerActivity } from "@/modules/career/repository";

export async function PATCH(request: Request, context: RouteContext<"/api/v1/career/activities/[activityId]">) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { activityId } = await context.params;
    careerIdSchema.parse(activityId);
    const input = updateActivitySchema.parse(await request.json());
    return Response.json({ activity: await updateCareerActivity(user.id, activityId, input) }, { status: 200 });
  } catch (error) { return jsonError(error); }
}
