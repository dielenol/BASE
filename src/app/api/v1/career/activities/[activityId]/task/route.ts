import { careerIdSchema } from "@/modules/career/schemas";
import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { careerTaskSchema, createCareerActivityTask } from "@/modules/career/integrations";
import { getDateKey } from "@/modules/tasks/domain";

export async function POST(request: Request, context: RouteContext<"/api/v1/career/activities/[activityId]/task">) {
  try { assertSameOrigin(request); const user = await requireUser(); const { activityId } = await context.params;
    careerIdSchema.parse(activityId);
    const input = careerTaskSchema.parse(await request.json());
    const result = await createCareerActivityTask(user.id, activityId, input, getDateKey(new Date(), user.timeZone));
    return Response.json(result, { status: result.reused ? 200 : 201 });
  } catch (error) { return jsonError(error); }
}
