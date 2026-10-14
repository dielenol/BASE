import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { importCaseSchema } from "@/modules/career/schemas";
import { importCareerCase } from "@/modules/career/repository";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = importCaseSchema.parse(await request.json());
    return Response.json({ case: await importCareerCase(user.id, input) }, { status: 201 });
  } catch (error) { return jsonError(error); }
}
