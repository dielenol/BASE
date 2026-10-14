import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { careerIdSchema, resumeSchema } from "@/modules/career/schemas";
import { updateCareerResume } from "@/modules/career/repository";

export async function PATCH(request: Request, context: RouteContext<"/api/v1/career/resumes/[resumeId]">) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { resumeId } = await context.params;
    careerIdSchema.parse(resumeId);
    const input = resumeSchema.parse(await request.json());
    return Response.json({ resume: await updateCareerResume(user.id, resumeId, input) }, { status: 200 });
  } catch (error) { return jsonError(error); }
}
