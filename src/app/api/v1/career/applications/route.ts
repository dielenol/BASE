import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { applicationSchema } from "@/modules/career/schemas";
import { createCareerApplication } from "@/modules/career/repository";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = applicationSchema.parse(await request.json());
    return Response.json({ application: await createCareerApplication(user.id, input) }, { status: 201 });
  } catch (error) { return jsonError(error); }
}
