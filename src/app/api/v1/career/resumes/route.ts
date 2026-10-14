import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { resumeSchema } from "@/modules/career/schemas";
import { createCareerResume } from "@/modules/career/repository";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = resumeSchema.parse(await request.json());
    return Response.json({ resume: await createCareerResume(user.id, input) }, { status: 201 });
  } catch (error) { return jsonError(error); }
}
