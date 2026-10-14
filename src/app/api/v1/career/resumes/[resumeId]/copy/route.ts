import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { careerIdSchema, resumeNameSchema } from "@/modules/career/schemas";
import { copyCareerResume } from "@/modules/career/repository";

export async function POST(request: Request, context: RouteContext<"/api/v1/career/resumes/[resumeId]/copy">) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { resumeId } = await context.params;
    careerIdSchema.parse(resumeId);
    const input = resumeNameSchema.parse(await request.json());
    return Response.json({ resume: await copyCareerResume(user.id, resumeId, input.name) }, { status: 201 });
  } catch (error) { return jsonError(error); }
}
