import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { caseSchema } from "@/modules/career/schemas";
import { createCareerCase } from "@/modules/career/repository";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = caseSchema.parse(await request.json());
    return Response.json({ case: await createCareerCase(user.id, input) }, { status: 201 });
  } catch (error) { return jsonError(error); }
}
