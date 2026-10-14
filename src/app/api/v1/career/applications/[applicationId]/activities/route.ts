import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { careerIdSchema, activitySchema } from "@/modules/career/schemas";
import { createCareerActivity } from "@/modules/career/repository";

export async function POST(request: Request, context: RouteContext<"/api/v1/career/applications/[applicationId]/activities">) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { applicationId } = await context.params;
    careerIdSchema.parse(applicationId);
    const input = activitySchema.parse(await request.json());
    return Response.json({ activity: await createCareerActivity(user.id, applicationId, input) }, { status: 201 });
  } catch (error) { return jsonError(error); }
}
