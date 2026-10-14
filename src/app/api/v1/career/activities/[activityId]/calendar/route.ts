import { careerIdSchema } from "@/modules/career/schemas";
import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { careerCalendarSchema, createCareerActivityCalendarEvent } from "@/modules/career/integrations";

export async function POST(request: Request, context: RouteContext<"/api/v1/career/activities/[activityId]/calendar">) {
  try { assertSameOrigin(request); const user = await requireUser(); const { activityId } = await context.params;
    careerIdSchema.parse(activityId);
    const input = careerCalendarSchema.parse(await request.json());
    const result = await createCareerActivityCalendarEvent(user.id, activityId, input);
    return Response.json(result, { status: result.queued ? 202 : result.reused ? 200 : 201 });
  } catch (error) { return jsonError(error); }
}
