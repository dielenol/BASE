import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { careerIdSchema, resumeNameSchema } from "@/modules/career/schemas";
import { createCareerResumeVersion } from "@/modules/career/repository";

export async function POST(request: Request, context: RouteContext<"/api/v1/career/resumes/[resumeId]/versions">) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { resumeId } = await context.params;
    careerIdSchema.parse(resumeId);
    const input = resumeNameSchema.parse(await request.json());
    return Response.json({ version: await createCareerResumeVersion(user.id, resumeId, input.name) }, { status: 201 });
  } catch (error) { return jsonError(error); }
}
