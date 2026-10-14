import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { careerIdSchema, submissionSchema } from "@/modules/career/schemas";
import { recordCareerSubmission } from "@/modules/career/repository";

export async function POST(request: Request, context: RouteContext<"/api/v1/career/applications/[applicationId]/submission">) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { applicationId } = await context.params;
    careerIdSchema.parse(applicationId);
    const input = submissionSchema.parse(await request.json());
    return Response.json({ application: await recordCareerSubmission(user.id, applicationId, input) }, { status: 201 });
  } catch (error) { return jsonError(error); }
}
